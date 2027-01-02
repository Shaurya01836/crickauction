import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { AuctionRoomDO } from '../cloudflare/AuctionRoomDO.js';

function makeDO(nowRef) {
  const orig = Date.now;
  Date.now = () => nowRef.t;
  const sqlite = new DatabaseSync(':memory:');
  const sockets = [];
  const stats = { setAlarms: 0, deleteAlarms: 0, failDelete: false };
  const ctx = {
    deadline: null,
    waitUntil(p) { ctx.background = p; },
    acceptWebSocket(ws) { sockets.push(ws); },
    getWebSockets: uid => sockets.filter(s => (!uid || s.uid === uid) && s.readyState === 1),
    storage: {
      sql: { exec: (sql, ...args) => sqlite.prepare(sql).all(...args) },
      transactionSync(fn) { sqlite.exec('BEGIN'); try { fn(); sqlite.exec('COMMIT'); } catch (e) { sqlite.exec('ROLLBACK'); throw e; } },
      getAlarm: () => ctx.deadline,
      setAlarm: at => { stats.setAlarms++; ctx.deadline = at; },
      deleteAlarm: () => {
        stats.deleteAlarms++;
        if (stats.failDelete) throw new Error('storage error');
        ctx.deadline = null;
      },
    },
  };
  const dir = new DatabaseSync(':memory:');
  dir.exec(readFileSync(new URL('../cloudflare/schema.sql', import.meta.url), 'utf8'));
  const env = {
    DB: {
      prepare(sql) {
        const stmt = dir.prepare(sql);
        return { all: () => stmt.all(), bind: (...args) => ({ all: () => stmt.all(...args) }) };
      },
      batch: async stmts => stmts.map(s => ({ results: s.all() })),
    },
  };
  let room = new AuctionRoomDO(ctx, env);
  const socket = uid => {
    const ws = { uid, readyState: 1, deserializeAttachment: () => ({ uid }), send() {}, close() { this.readyState = 3; } };
    sockets.push(ws);
    return ws;
  };
  const http = (uid, body) => room.fetch(new Request('https://room/api/room/OPT1', { method: 'POST', headers: { 'X-Room-User': uid }, body: JSON.stringify(body) }));
  const send = async (ws, action) => {
    await room.webSocketMessage(ws, JSON.stringify({ ...action, requestId: `r_${Math.random()}` }));
  };
  return {
    ctx, stats, socket, http, send,
    get room() { return room; },
    read: () => room.read(),
    restore: () => { room = new AuctionRoomDO(ctx, env); },
    cleanup: () => { Date.now = orig; },
  };
}

test('Optimization #1: earlier-alarm retention skips per-bid setAlarm and never sells prematurely', async () => {
  const now = { t: 1_700_000_000_000 };
  const f = makeDO(now);
  try {
    await f.http('u0', { type: 'create', auctionType: 'sprint5', name: 'Host', team: 'CSK', isPublic: false });
    await f.http('u1', { type: 'join', name: 'Guest', team: 'MI' });
    const h = f.socket('u0');
    const g = f.socket('u1');
    f.room.cachedState = undefined;
    await f.send(h, { type: 'start' });

    // Clear initial dirty flush alarm
    now.t = f.ctx.deadline;
    f.ctx.deadline = null;
    await f.room.alarm();

    const pid = f.read().currentAuction.playerId;
    const initialTimer = f.read().currentAuction.timerEndsAt;
    assert.equal(f.ctx.deadline, initialTimer, 'alarm armed for initial 15s lot timer');
    f.stats.setAlarms = 0;

    // Bid #1 caps timer to now + 10s (< initial 15s) -> replaces later alarm once.
    now.t += 1000;
    await f.send(g, { type: 'bid', expectedPlayerId: pid });
    const afterFirstBid = f.read().currentAuction.timerEndsAt;
    assert.ok(afterFirstBid < initialTimer, 'first bid clamps 15s opening timer down to 10s');
    assert.equal(f.ctx.deadline, afterFirstBid, 'genuinely earlier deadline replaces later alarm');
    assert.equal(f.stats.setAlarms, 1);

    // Bids #2-4 extend timerEndsAt: keep earlier alarm -> 0 extra setAlarm calls!
    for (let i = 1; i < 4; i++) {
      now.t += 1500;
      await f.send(i % 2 === 0 ? g : h, { type: 'bid', expectedPlayerId: pid });
    }
    const authDeadline = f.read().currentAuction.timerEndsAt;
    assert.ok(authDeadline > afterFirstBid, 'timerEndsAt must advance');
    assert.equal(f.ctx.deadline, afterFirstBid, 'earlier alarm must be retained');
    assert.equal(f.stats.setAlarms, 1, 'no redundant setAlarm during bid burst');

    // Earlier alarm fires -> must NOT sell early; must reschedule for authDeadline
    now.t = afterFirstBid;
    f.ctx.deadline = null;
    await f.room.alarm();
    assert.equal(f.read().currentAuction.status, 'bidding', 'must not finalize before authoritative deadline');
    assert.equal(f.ctx.deadline, authDeadline, 'must reschedule to authoritative timerEndsAt');

    // Authoritative deadline fires -> sells exactly once
    now.t = authDeadline;
    f.ctx.deadline = null;
    await f.room.alarm();
    assert.equal(f.read().currentAuction.status, 'sold');

    // Earlier deadline MUST still replace a later alarm
    const later = now.t + 20_000;
    f.room.confirmedAlarm = { at: later };
    f.ctx.deadline = later;
    await f.room.schedule({ ...f.read(), currentAuction: { status: 'bidding', timerEndsAt: now.t + 2000 } });
    assert.equal(f.ctx.deadline, now.t + 2000, 'genuinely earlier deadline must replace later alarm');
  } finally {
    f.cleanup();
  }
});

test('Optimization #2: skip redundant deleteAlarm after confirmed null, retry after failure or cold wake', async () => {
  const now = { t: 1_700_000_000_000 };
  const f = makeDO(now);
  try {
    await f.http('u0', { type: 'create', auctionType: 'sprint5', name: 'Host', team: 'CSK', isPublic: false });
    const h = f.socket('u0');
    f.room.cachedState = undefined;
    await f.http('u0', { type: 'cancel' });
    now.t = f.ctx.deadline;
    f.ctx.deadline = null;
    await f.room.alarm(); // clears dirty -> idle terminal room

    f.stats.deleteAlarms = 0;
    // alarm() already confirmed null via deleteAlarm(), so repeated idle schedules skip it!
    await f.room.schedule(f.read());
    await f.room.schedule(f.read());
    assert.equal(f.stats.deleteAlarms, 0, 'confirmed null must skip redundant deleteAlarm');

    // Cold wake resets confirmedAlarm to unknown -> cancels once again safely
    f.restore();
    await f.room.schedule(f.read());
    assert.equal(f.stats.deleteAlarms, 1);

    // Failed deleteAlarm leaves state unknown so next attempt retries
    f.restore();
    f.stats.failDelete = true;
    await assert.rejects(f.room.schedule(f.read()), /storage error/);
    assert.equal(f.stats.deleteAlarms, 2);
    f.stats.failDelete = false;
    await f.room.schedule(f.read());
    assert.equal(f.stats.deleteAlarms, 3);
  } finally {
    f.cleanup();
  }
});
