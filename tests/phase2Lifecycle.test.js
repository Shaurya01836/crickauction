import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { generateKeyPairSync, sign } from 'node:crypto';
import worker from '../cloudflare/worker.js';
import { AuctionRoomDO } from '../cloudflare/AuctionRoomDO.js';
import { routeRoom } from '../cloudflare/roomRoute.js';
import { classifyRoomForCleanup, planHistoricalCleanup } from '../cloudflare/cleanupDryRun.mjs';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
function firebaseToken(sub) {
  const enc = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const body = enc({ kid: 'p2', alg: 'RS256' }) + '.' + enc({
    sub, aud: 'p2', iss: 'https://securetoken.google.com/p2', exp: now + 600, iat: now,
    firebase: { sign_in_provider: 'google.com' }, email_verified: true,
  });
  return body + '.' + sign('sha256', Buffer.from(body), privateKey).toString('base64url');
}

function makeD1(t, { withAiLease = true } = {}) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec(readFileSync('cloudflare/schema.sql', 'utf8'));
  if (withAiLease) sql.exec(readFileSync('cloudflare/migrations/0006_ai_lease.sql', 'utf8'));
  const DB = {
    prepare(query) {
      const stmt = sql.prepare(query);
      return {
        bind(...params) {
          const args = query.includes('?1') ? [Object.fromEntries(params.map((x, i) => [i + 1, x]))] : params;
          return {
            first: () => stmt.get(...args),
            run: () => ({ meta: stmt.run(...args) }),
            all: () => ({ results: stmt.all(...args) }),
          };
        },
        first: () => stmt.get(),
        run: () => ({ meta: stmt.run() }),
        all: () => ({ results: stmt.all() }),
      };
    },
    batch: async stmts => stmts.map(s => ({ results: s.all() })),
  };
  return { sql, DB };
}

function makeDO(DB, envExtra = {}) {
  const sqlite = new DatabaseSync(':memory:');
  const sockets = [];
  let deleted = false;
  let deadline = null;
  const ctx = {
    waitUntil(p) { ctx.bg = p; },
    acceptWebSocket(ws) { sockets.push(ws); },
    getWebSockets: uid => sockets.filter(s => !uid || s.uid === uid),
    storage: {
      sql: { exec: (q, ...args) => sqlite.prepare(q).all(...args) },
      transactionSync(fn) { sqlite.exec('BEGIN'); try { fn(); sqlite.exec('COMMIT'); } catch (e) { sqlite.exec('ROLLBACK'); throw e; } },
      getAlarm: () => deadline,
      async setAlarm(at) { deadline = at; },
      async deleteAlarm() { deadline = null; },
      async deleteAll() {
        deleted = true;
        deadline = null;
        for (const r of sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()) {
          sqlite.exec(`DROP TABLE IF EXISTS "${r.name}"`);
        }
        sqlite.exec('CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
      },
    },
  };
  const env = { DB, FIREBASE_PROJECT_ID: 'p2', ...envExtra };
  let inst = new AuctionRoomDO(ctx, env);
  const sock = uid => {
    const ws = { uid, readyState: 1, deserializeAttachment: () => ({ uid }), send() {}, close() { ws.readyState = 3; } };
    sockets.push(ws);
    return ws;
  };
  const http = (uid, body, id = 'ROOM01') => inst.fetch(new Request(`https://room/api/room/${id}`, {
    method: 'POST', headers: { 'X-Room-User': uid }, body: JSON.stringify(body),
  }));
  const send = (ws, a) => inst.webSocketMessage(ws, JSON.stringify({ ...a, requestId: '1' }));
  const restore = () => { inst = new AuctionRoomDO(ctx, env); };
  return { ctx, sockets, sock, http, send, restore, get inst() { return inst; }, get deleted() { return deleted; }, get deadline() { return deadline; }, set deadline(v) { deadline = v; } };
}

test('Task 1: terminal summaries serve from D1 while missing finalTeams falls back to DO', async t => {
  const { sql, DB } = makeD1(t);
  let doHits = 0;
  const env = {
    DB, FIREBASE_PROJECT_ID: 'p2',
    AUCTION_ROOMS: { getByName: () => ({ fetch: async () => { doHits++; return Response.json({ auction: { id: 'LEGACY1', fromDO: true }, teams: [] }); } }) },
  };
  t.mock.method(globalThis, 'fetch', async () => Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'p2' }] }));
  const callSummary = async id => {
    const req = new Request(`https://example.org/api/room/${id}`, {
      method: 'POST', headers: { Authorization: 'Bearer ' + firebaseToken('host') },
      body: JSON.stringify({ type: 'summary' }),
    });
    const res = await routeRoom(req, env, ['/', 'api', id], (d, s = 200) => Response.json(d, { status: s }), r => r);
    return res.json();
  };

  // Completed with finalTeams -> D1 only (zero DO wakes)
  sql.prepare('INSERT INTO auctions(id,status,auction_type,squad_limit,overseas_limit,settings,players,created_at) VALUES (?,?,?,?,?,?,?,?)')
    .run('DONE01', 'completed', 'mega', 25, 8, JSON.stringify({ budget: 120, finalTeams: [{ teamId: 'CSK', squad: [] }] }), JSON.stringify([{ id: 'host', name: 'Host', isHost: true }]), 1000);
  const doneRes = await callSummary('DONE01');
  assert.equal(doHits, 0);
  assert.equal(doneRes.auction.id, 'DONE01');
  assert.equal(doneRes.auction.hostId, 'host');
  assert.deepEqual(doneRes.teams, [{ teamId: 'CSK', squad: [] }]);

  // Cancelled without finalTeams -> D1 only (zero DO wakes)
  sql.prepare('INSERT INTO auctions(id,status,auction_type,squad_limit,overseas_limit,settings,players,created_at) VALUES (?,?,?,?,?,?,?,?)')
    .run('CANC01', 'cancelled', 'mega', 25, 8, JSON.stringify({ budget: 120 }), JSON.stringify([{ id: 'host', name: 'Host', isHost: true }]), 1000);
  const cancRes = await callSummary('CANC01');
  assert.equal(doHits, 0);
  assert.equal(cancRes.auction.status, 'cancelled');
  assert.deepEqual(cancRes.teams, []);

  // Completed WITHOUT finalTeams (802 protected rooms case) -> falls back to DO
  sql.prepare('INSERT INTO auctions(id,status,auction_type,squad_limit,overseas_limit,settings,players,created_at) VALUES (?,?,?,?,?,?,?,?)')
    .run('LEGACY1', 'completed', 'mega', 25, 8, JSON.stringify({ budget: 120 }), JSON.stringify([{ id: 'host', name: 'Host', isHost: true }]), 1000);
  const legRes = await callSummary('LEGACY1');
  assert.equal(doHits, 1);
  assert.equal(legRes.auction.fromDO, true);
});

test('Task 2: D1 atomic AI lease prevents duplicate concurrent calls and serves cached analysis', async t => {
  const { sql, DB } = makeD1(t, { withAiLease: true });
  const analysis = { winner: { teamId: 'CSK', score: 91 }, teams: [{ teamId: 'CSK', score: 91 }], generatedAt: Date.now() };
  sql.prepare('INSERT INTO auctions(id,status,settings,players,ai_analysis,created_at) VALUES (?,?,?,?,?,?)')
    .run('AI0001', 'completed', JSON.stringify({ finalTeams: [{ teamId: 'CSK', squad: [] }] }), JSON.stringify([{ id: 'host', name: 'Host', isHost: true }]), JSON.stringify(analysis), 1000);

  let doHits = 0;
  const env = {
    DB, FIREBASE_PROJECT_ID: 'p2', ENABLE_TERMINAL_CLEANUP: 'true',
    AUCTION_ROOMS: { getByName: () => ({ fetch: async () => { doHits++; return Response.json({ success: true }); } }) },
  };
  t.mock.method(globalThis, 'fetch', async () => Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'p2' }] }));

  // Cached hit with cleanup enabled uses D1 lease only and never wakes DO.
  const req = new Request('https://example.org/api/auctions/AI0001/ai-rating', {
    method: 'POST',
    headers: { Origin: 'https://crickauction.in', Authorization: 'Bearer ' + firebaseToken('host'), 'Content-Type': 'application/json' },
    body: JSON.stringify({ teams: [{ teamId: 'CSK' }] }),
  });
  const res = await worker.fetch(req, env, { waitUntil() {} });
  const data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.cached, true);
  assert.equal(data.analysis.winner.teamId, 'CSK');
  assert.equal(doHits, 0);
  // Lease released cleanly after completion.
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM ai_leases').get().n, 0);

  // Active lease returns 409 (prevents concurrent duplicate generation).
  sql.prepare('INSERT INTO ai_leases(auction_id, owner, expires_at) VALUES (?,?,?)').run('AI0001', 'other-req', Date.now() + 60_000);
  const res2 = await worker.fetch(new Request('https://example.org/api/auctions/AI0001/ai-rating', {
    method: 'POST',
    headers: { Origin: 'https://crickauction.in', Authorization: 'Bearer ' + firebaseToken('host'), 'Content-Type': 'application/json' },
    body: JSON.stringify({ teams: [{ teamId: 'CSK' }] }),
  }), env, { waitUntil() {} });
  assert.equal(res2.status, 409);
  assert.equal(doHits, 0);
});

test('Task 3: cleanup stays off by default, protects incomplete archives, and deletes safely when enabled', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 10000 });
  const { sql, DB } = makeD1(t);

  // Default (flag OFF): no cleanup scheduled or run.
  const off = makeDO(DB);
  await off.http('host', { type: 'create', name: 'H', team: 'MI', auctionType: 'mega' }, 'OFF001');
  const hOff = off.sock('host');
  await off.send(hOff, { type: 'cancel' });
  t.mock.timers.tick(1500);
  await off.inst.alarm();
  assert.equal(off.inst.read().cleanupAt, undefined);
  assert.equal(off.deleted, false);

  // Enabled: failed mirror does NOT schedule cleanupAt.
  const on = makeDO(DB, { ENABLE_TERMINAL_CLEANUP: 'true' });
  await on.http('host', { type: 'create', name: 'H', team: 'MI', auctionType: 'mega' }, 'DEL001');
  const hOn = on.sock('host');
  await on.send(hOn, { type: 'cancel' });
  const origMirror = on.inst.mirror.bind(on.inst);
  on.inst.mirror = async () => { throw new Error('D1 down'); };
  t.mock.timers.tick(1500);
  await assert.rejects(on.inst.alarm(), /D1 down/);
  assert.equal(on.inst.read().cleanupAt, undefined);
  assert.equal(on.deleted, false);

  // Retry succeeds -> cleanupAt scheduled 24h out.
  on.inst.mirror = origMirror;
  t.mock.timers.tick(5000);
  await on.inst.alarm();
  const cleanupAt = on.inst.read().cleanupAt;
  assert.ok(cleanupAt === Date.now() + 24 * 60 * 60 * 1000);

  // Connected socket defers deletion by 1h.
  t.mock.timers.tick(cleanupAt - Date.now());
  await on.inst.alarm();
  assert.equal(on.deleted, false);
  assert.equal(on.inst.read().cleanupAt, Date.now() + 60 * 60 * 1000);

  // Disconnect socket + restart -> verifies D1 archive and deletes DO storage idempotently.
  await on.inst.webSocketClose(hOn);
  on.restore();
  t.mock.timers.tick(60 * 60 * 1000);
  await on.inst.alarm();
  assert.equal(on.deleted, true);

  // Stale alarm after deleteAll() does not recreate state.
  await on.inst.alarm();
  assert.equal(on.inst.read().id, undefined);
  assert.equal(sql.prepare('SELECT status FROM auctions WHERE id = ?').get('DEL001').status, 'cancelled');
});

test('Task 4: dry-run planner classifies eligible, protected, skipped, failed across batches', async t => {
  const { sql, DB } = makeD1(t);
  const now = 10_000_000_000;
  const old = now - 48 * 60 * 60 * 1000;
  const fresh = now - 60 * 60 * 1000;
  const ins = sql.prepare('INSERT INTO auctions(id,status,settings,created_at) VALUES (?,?,?,?)');
  ins.run('A1', 'completed', JSON.stringify({ finalTeams: [{ teamId: 'CSK' }] }), old); // eligible
  ins.run('A2', 'completed', JSON.stringify({ budget: 120 }), old); // protected (no finalTeams)
  ins.run('A3', 'cancelled', JSON.stringify({}), old); // eligible
  ins.run('A4', 'cancelled', JSON.stringify({}), fresh); // skipped (<24h)
  ins.run('A5', 'waiting', JSON.stringify({}), old); // protected
  ins.run('A6', 'paused', JSON.stringify({}), old); // protected
  ins.run('A7', 'active', JSON.stringify({}), old); // protected
  ins.run('A8', 'completed', '{broken-json', old); // failed

  assert.equal(classifyRoomForCleanup({ id: 'A2', status: 'completed', settings: '{}', created_at: old }, now), 'protected');
  const part1 = await planHistoricalCleanup(DB, { batchSize: 4, maxBatches: 1, now });
  assert.equal(part1.dryRun, true);
  assert.equal(part1.cursor, 'A4');
  const part2 = await planHistoricalCleanup(DB, { batchSize: 4, cursor: part1.cursor, now });
  assert.equal(part1.eligible + part2.eligible, 2);
  assert.equal(part1.protected + part2.protected, 4);
  assert.equal(part1.skipped + part2.skipped, 1);
  assert.equal(part1.failed + part2.failed, 1);
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM auctions').get().n, 8);
});

