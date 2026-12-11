import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../cloudflare/worker.js';

test('live auction count uses the status index and shares the cache with public rooms', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(readFileSync(new URL('../cloudflare/schema.sql', import.meta.url), 'utf8'));
  db.exec(`INSERT INTO auctions (id, status, is_public, host_online, created_at) VALUES
    ('LIVE1', 'active', 0, 0, 0),
    ('LIVE2', 'active', 1, 1, 0),
    ('WAIT1', 'waiting', 1, 1, unixepoch()*1000),
    ('ARCH1', 'archived', 1, 1, unixepoch()*1000),
    ('PAUSE1', 'paused', 1, 1, 0),
    ('DONE1', 'completed', 1, 0, 0),
    ('CANCEL1', 'cancelled', 1, 0, 0)`);
  const entries = new Map();
  t.mock.method(globalThis, 'fetch', () => { throw new Error('Unexpected upstream fetch'); });
  const oldCaches = globalThis.caches;
  globalThis.caches = { default: {
    match: async key => entries.get(key.url)?.clone(),
    put: async (key, response) => entries.set(key.url, response),
  } };
  t.after(() => { globalThis.caches = oldCaches; });
  let countQueries = 0;
  const env = { DB: { prepare(sql) {
    assert.match(sql.trim(), /^SELECT\b/i);
    if (sql.includes('COUNT(*)')) {
      countQueries++;
      assert.match(db.prepare('EXPLAIN QUERY PLAN ' + sql).get().detail, /COVERING INDEX.*status/i);
    }
    const stmt = db.prepare(sql);
    return {
      first: async () => stmt.get(),
      bind: (...args) => ({ all: async () => ({ results: stmt.all(...args) }) }),
    };
  } } };
  const get = path => worker.fetch(new Request('https://example.test' + path), env, { waitUntil() {} });
  const stats = await get('/api/stats');
  assert.equal(stats.status, 200);
  assert.equal(stats.headers.get('cache-control'), 'public, max-age=30, s-maxage=120');
  assert.deepEqual(await stats.json(), { activeCount: 2 });

  const rooms = await (await get('/api/public-rooms')).json();
  assert.equal(rooms.activeCount, 2);
  assert.deepEqual(rooms.data.map(room => room.id), ['WAIT1']);
  assert.equal(countQueries, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM auctions').get().count, 7);

  db.exec("UPDATE auctions SET status='completed' WHERE id='LIVE1'");
  assert.deepEqual(await (await get('/api/stats')).json(), { activeCount: 2 });
  entries.clear();
  assert.deepEqual(await (await get('/api/stats')).json(), { activeCount: 1 });
  assert.equal(countQueries, 2);
});
