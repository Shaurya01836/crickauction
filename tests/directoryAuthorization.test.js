import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../cloudflare/worker.js';

test('saved directory records reject legacy writes and require a verified admin for deletion', async t => {
  const project = 'directory-test';
  const email = 'admin@example.com';
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const token = (address, verified) => {
    const header = encode({ alg: 'RS256', kid: 'directory-test' });
    const claims = encode({
      aud: project, iss: 'https://securetoken.google.com/' + project,
      sub: 'user', iat: now, exp: now + 60, email: address, email_verified: verified,
    });
    const signed = header + '.' + claims;
    return signed + '.' + sign('sha256', Buffer.from(signed), privateKey).toString('base64url');
  };
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'directory-test' }],
  }));
  let writes = 0;
  const env = {
    FIREBASE_PROJECT_ID: project,
    ADMIN_EMAIL: email,
    DB: {
      prepare: sql => ({ bind: (...args) => ({ sql, args, first: async () => null }) }),
      batch: async () => { writes++; },
    },
  };
  const request = (path, method, jwt, configuration = env, body) => worker.fetch(new Request('https://worker.test' + path, {
    method,
    body: body && JSON.stringify(body),
    headers: {
      Origin: 'https://crickauction.in',
      'X-CrickAuction-Client': 'crickauction-web',
      ...(jwt ? { Authorization: 'Bearer ' + jwt } : {}),
    },
  }), configuration);

  for (const [path, method] of [
    ['/api/auctions', 'POST'],
    ['/api/auctions/ABC123', 'PATCH'],
    ['/api/teams', 'POST'],
    ['/api/teams/batch', 'POST'],
  ]) assert.equal((await request(path, method)).status, 404);
  const path = '/api/auctions/ABC123';
  assert.equal((await request(path, 'DELETE')).status, 401);
  assert.equal((await request(path, 'DELETE', token(email, false))).status, 403);
  assert.equal((await request(path, 'DELETE', token('guest@example.com', true))).status, 403);
  assert.equal((await request(path, 'DELETE', token(email, true), { ...env, ADMIN_EMAIL: undefined })).status, 403);
  assert.equal((await request('/api/admin/auctions', 'GET')).status, 401);
  assert.equal((await request('/api/admin/reconcile-stats', 'POST')).status, 401);
  assert.equal(writes, 0);
  assert.equal((await request(path, 'DELETE', token(email, true))).status, 200);
  assert.equal(writes, 1);

  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec(readFileSync(new URL('../cloudflare/schema.sql', import.meta.url), 'utf8'));
  sqlite.exec(`INSERT INTO auctions (id, status, created_at) VALUES
      ('LIVE', 'active', 1), ('PAUSE', 'paused', 2), ('DONE', 'completed', 3), ('ARCH', 'active', 4);
    INSERT INTO teams (id, auction_id, user_id, team_id, team_name, created_at)
      VALUES ('DONE_TEAM', 'DONE', 'user', 'MI', 'Mumbai', 3), ('ARCH_TEAM', 'ARCH', 'user', 'CSK', 'Chennai', 4);`);
  const adminEnv = { ...env, AUCTION_ROOMS: { getByName: () => ({ fetch: () => assert.fail('Reserved room reached the Durable Object') }) }, DB: {
    prepare: sql => {
      const statement = sqlite.prepare(sql);
      const bind = (...args) => ({
        first: async () => sql.includes('?1') ? statement.get({ 1: args[0] }) : statement.get(...args),
        all: async () => ({ results: statement.all(...args) }),
      });
      return { ...bind(), bind };
    },
    batch: async statements => Promise.all(statements.map(stmt => stmt.all())),
  } };
  const getCounts = async () => {
    const response = await request('/api/admin/auctions', 'GET', token(email, true), adminEnv);
    assert.equal(response.status, 200);
    const { totalCount, activeCount, completedCount } = await response.json();
    return { totalCount, activeCount, completedCount };
  };
  assert.deepEqual(await getCounts(), { totalCount: 4, activeCount: 2, completedCount: 1 });
  sqlite.exec("UPDATE auctions SET status = 'archived' WHERE id = 'ARCH'");
  assert.deepEqual(await getCounts(), { totalCount: 4, activeCount: 1, completedCount: 1 });
  assert.equal(sqlite.prepare("SELECT status FROM auctions WHERE id = 'PAUSE'").get().status, 'paused');
  assert.equal(sqlite.prepare("SELECT auction_id FROM teams WHERE id = 'DONE_TEAM'").get().auction_id, 'DONE');
  const admin = token(email, true);
  const archived = await request('/api/admin/auctions?status=archived', 'GET', admin, adminEnv);
  assert.deepEqual((await archived.json()).auctions.map(row => row.id), ['ARCH']);
  assert.equal((await request('/api/auctions/ARCH', 'DELETE', admin, adminEnv)).status, 409);
  const history = await request('/api/history?userId=user', 'GET', admin, adminEnv);
  assert.deepEqual((await history.json()).data.map(row => [row.roomId, row.status]), [['ARCH', 'archived'], ['DONE', 'completed']]);
  const collision = await request('/api/room/ARCH', 'POST', admin, adminEnv, { type: 'create' });
  assert.equal(collision.status, 409);
  assert.equal((await collision.json()).code, 'ROOM_CODE_TAKEN');
});
