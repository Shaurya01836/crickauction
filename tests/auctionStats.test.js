import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { rebuildAuctionStats } from '../cloudflare/auctionStats.js';

test('weekly snapshot reads multiple pages, skips identical writes and removes aged-out auctions', async () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../cloudflare/schema.sql', import.meta.url), 'utf8'));
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    return { bind: (...args) => ({ all: () => ({ results: statement.all(...args) }), run: () => statement.run(...args) }) };
  } };
  const week = 7 * 24 * 60 * 60 * 1000;
  const now = 2 * week;
  const auction = sqlite.prepare('INSERT INTO auctions (id, auction_type, status, created_at) VALUES (?, ?, ?, ?)');
  auction.run('A', 'mini', 'completed', now - week + 10);
  // These auctions share a timestamp with B and fill the first page.
  for (let i = 0; i < 105; i++) auction.run(`empty-${i}`, 'mini', 'completed', now);
  auction.run('B', 'hundred', 'completed', now);
  auction.run('C', 'mini', 'active', now);
  const team = sqlite.prepare('INSERT INTO teams (id, auction_id, user_id, team_id, team_name, squad, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const squad = [{ id: 'p_136', bid: 2 }, { id: 'retained', bid: 10, isRetained: true }, { id: 'trade', bid: 3, isTraded: true }, 'legacy-id'];
  team.run('A1', 'A', 'human', 'GT', 'GT', JSON.stringify(squad), now);
  team.run('A2', 'A', 'bot_CSK', 'CSK', 'CSK', JSON.stringify(squad), now);
  team.run('B1', 'B', 'human', 'LSP', 'LSP', JSON.stringify([{ id: 'h_1', bid: 0.031 }]), now);
  team.run('C1', 'C', 'human', 'GT', 'GT', JSON.stringify(squad), now);

  const stored = () => sqlite.prepare('SELECT payload, updated_at FROM auction_stats_snapshot').get();
  await rebuildAuctionStats(db, now);
  const { totals, modes } = JSON.parse(stored().payload);
  assert.deepEqual(totals, { auctions: 2, managers: 1, purchases: 2 });
  assert.equal(modes.find(mode => mode.id === 'mini').spend, 2);
  assert.equal(modes.find(mode => mode.id === 'hundred').spend, 0.031);
  assert.ok(!stored().payload.includes('human'));
  await rebuildAuctionStats(db, now + 1);
  assert.equal(stored().updated_at, now);
  await rebuildAuctionStats(db, now + 11);
  assert.deepEqual(JSON.parse(stored().payload).totals, { auctions: 1, managers: 1, purchases: 1 });
  sqlite.prepare('DELETE FROM auctions WHERE id = ?').run('B');
  await rebuildAuctionStats(db, now + 12);
  assert.equal(JSON.parse(stored().payload).totals.auctions, 0);
  sqlite.close();
});
