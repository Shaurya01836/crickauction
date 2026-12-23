import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { budget, drawStatAuctionBattle, formatStatAuctionValue, STAT_AUCTION_RANK_POINTS, publicStatAuctionRound } from '../src/features/mini-games/stat-auction/statAuction.js';
import { createSeededRng } from '../src/features/mini-games/shared/utils/seededRandom.js';

const players = JSON.parse(fs.readFileSync('public/data/ipl-mini-games.json', 'utf8')).players;

test('drawStatAuctionBattle creates 5 rounds of 4 unique hidden-stat cards with unambiguous ranks', () => {
  const rng = createSeededRng('stat-auction-seed');
  for (let i = 0; i < 25; i++) {
    const draw = drawStatAuctionBattle(players, { rounds: 5, rng });
    assert.equal(draw.length, 5);
    const seenIds = new Set();
    for (const round of draw) {
      assert.equal(round.cards.length, 4);
      assert.equal(new Set(round.cards.map(c => c.value)).size, 4);
      assert.deepEqual([...round.cards.map(c => c.points)].sort((a, b) => b - a), STAT_AUCTION_RANK_POINTS);
      for (const c of round.cards) {
        assert.equal(seenIds.has(c.id), false);
        seenIds.add(c.id);
        assert.ok(formatStatAuctionValue(round, c.value).length > 0);
      }
      const best = [...round.cards].sort((a, b) => round.lowerBetter ? a.value - b.value : b.value - a.value)[0];
      assert.equal(best.points, 100);
      const pub = publicStatAuctionRound(round);
      const prices = pub.cards.map(c => c.price);
      assert.ok(Math.max(...prices) - Math.min(...prices) <= 2);
      assert.ok(prices.filter(p => p === best.price).length >= 2);
      assert.equal(new Set(round.cards.map(c => formatStatAuctionValue(round, c.value))).size, 4);
      const values = round.cards.map(c => c.value);
      assert.ok(Math.min(...values) >= 0.8 * Math.max(...values) - 1e-8);
      for (const c of pub.cards) {
        assert.equal(c.price, round.cards[c.slot].price);
        assert.ok(Number.isInteger(c.price) && c.price >= 5 && c.price <= 11);
        assert.equal(c.name, round.cards[c.slot].name);
        assert.equal('id' in c, false);
        assert.equal(c.image, round.cards[c.slot].image);
        assert.equal('value' in c, false);
        assert.equal('points' in c, false);
      }
    }
  }
});


test('Stat Auction allows a perfect score and rotates players on replay', () => {
  const rng = createSeededRng('replay');
  let previous = [];
  const seen = new Set();
  for (let n = 0; n < 100; n++) {
    const draw = drawStatAuctionBattle(players, { rng, previous });
    const recent = new Set(previous.flatMap(r => r.cards.map(c => c.id)));
    assert.equal(draw.length, 5);
    const picks = [];
    let bargains = 0;
    for (const [i, round] of draw.entries()) {
      for (const c of round.cards) {
        assert.ok(!recent.has(c.id));
        seen.add(c.name);
      }
      const slot = round.cards.findIndex(c => c.points === 100);
      const price = round.cards[slot].price;
      assert.ok(price <= budget(draw, picks, i).limit);
      assert.equal(price, round.cards.find(c => c.points === 70).price);
      if (round.cards.some(c => c.price > price)) bargains++;
      picks.push({ slot });
    }
    assert.equal(bargains, 1);
    assert.equal(budget(draw, picks, 5).remaining, 0);
    previous = draw;
  }
  for (const name of ['Mandeep Singh', 'Saurabh Tiwary', 'Dhawal Kulkarni', 'Karn Sharma',
    'Shahbaz Nadeem', 'Moises Henriques', 'Siddarth Kaul', 'Shreyas Gopal', 'Varun Aaron']) {
    assert.ok(!seen.has(name));
  }
});

test('Stat Auction mixes shared prices and every legal path can finish', () => {
  const rng = createSeededRng('shared-prices');
  const counts = [0, 0, 0, 0, 0];
  for (let n = 0; n < 100; n++) {
    const draw = drawStatAuctionBattle(players, { rng });
    let paths = [[]];
    for (const [i, round] of draw.entries()) {
      const prices = round.cards.map(c => c.price);
      counts[prices.filter(price => price === Math.max(...prices)).length]++;
      paths = paths.flatMap(picks => {
        const { limit } = budget(draw, picks, i);
        const legal = prices.flatMap((price, slot) => price <= limit ? [[...picks, { slot }]] : []);
        assert.ok(legal.length);
        return legal;
      });
    }
    assert.ok(paths.every(picks => budget(draw, picks, draw.length).remaining >= 0));
  }
  assert.equal(counts[2], 200);
  assert.ok(counts[3] >= 125 && counts[3] <= 175);
  assert.equal(counts[4], 300 - counts[3]);
});

test('Stat Auction keeps current players and only the selected pre-2020 icons', () => {
  const pool = players.filter(p => ['Sachin Tendulkar', 'Zaheer Khan', 'Parthiv Patel', 'Vinay Kumar'].includes(p.name));
  const recent = [2020, 2025].map(year => ({ id: String(year), yrs: [2019, year] }));
  const fixture = [...pool, ...recent].map(({ id, yrs }, i) => ({ id, yrs, m: 100, r: 1000 + i }));
  const [matches] = drawStatAuctionBattle(fixture, { rounds: 1, rng: () => 0.999 });
  assert.deepEqual(new Set(matches.cards.map(c => c.id)), new Set(['p_1045', 'cs_91a4a398', '2020', '2025']));
});
