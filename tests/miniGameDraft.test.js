import test from 'node:test';
import assert from 'node:assert/strict';
import { availablePlayers, drawFranchises, drawRanking, randomOpenRank, startRankingTimer } from '../src/features/mini-games/draft/draft.js';
import { isOverseasPlayer } from '../src/lib/auctionDisplay.js';
import { createSeededRng } from '../src/features/mini-games/shared/utils/seededRandom.js';

test('Blind Ranking mixes in at most one surprise and can reveal it at any rank', () => {
  const rng = createSeededRng('ranking');
  const positions = new Set();
  for (let i = 0; i < 200; i++) {
    const draw = drawRanking(rng);
    assert.equal(draw.length, 5);
    assert.equal(new Set(draw.map(p => p.id)).size, 5);
    const surprise = p => p.rating < 80 && (p.stats?.matches ?? 0) < 80;
    assert.ok(draw.filter(surprise).length <= 1);
    positions.add(draw.findIndex(surprise));
  }
  assert.deepEqual(positions, new Set([-1, 0, 1, 2, 3, 4]));
});

test('Blind Ranking timeouts fill only unclaimed ranks, including the final spot', () => {
  const slots = [null, 'locked', null, 'locked', null];
  for (let i = 0; i < 3; i++) {
    const rank = randomOpenRank(slots);
    assert.equal(slots[rank], null);
    slots[rank] = 'auto';
  }
  assert.deepEqual(slots, ['auto', 'locked', 'auto', 'locked', 'auto']);
});

function rankingClock(t) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  t.mock.method(performance, 'now', () => Date.now());
  return new EventTarget();
}

test('Blind Ranking counts only visible time and expires once at 20 seconds', t => {
  const page = rankingClock(t);
  const ticks = [];
  const stop = startRankingTimer(page, left => ticks.push(left));
  t.mock.timers.tick(8000);
  assert.equal(ticks.at(-1), 12);
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  t.mock.timers.tick(30000);
  assert.equal(ticks.at(-1), 12);
  page.hidden = false;
  page.dispatchEvent(new Event('visibilitychange'));
  t.mock.timers.tick(11999);
  assert.equal(ticks.at(-1), 1);
  t.mock.timers.tick(1);
  assert.equal(ticks.at(-1), 0);
  t.mock.timers.tick(20000);
  assert.equal(ticks.filter(left => left === 0).length, 1);
  stop();
});

test('Blind Ranking manual pick cleanup cancels the old deadline and gives the next player 20 seconds', t => {
  const page = rankingClock(t);
  const stop = startRankingTimer(page, () => assert.fail('Old timer fired'));
  t.mock.timers.tick(900);
  stop();
  const ticks = [];
  const leave = startRankingTimer(page, left => ticks.push(left));
  t.mock.timers.tick(19100);
  assert.equal(ticks.at(-1), 1);
  leave();
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  page.hidden = false;
  page.dispatchEvent(new Event('visibilitychange'));
  t.mock.timers.tick(20000);
  assert.equal(ticks.at(-1), 1);
});

test('Roulette combines retained squads and all 68 purchases without duplicating players', () => {
  const sizes = { MI: 24, CSK: 25, RCB: 25, KKR: 25, SRH: 25, RR: 25, DC: 25, PBKS: 25, LSG: 25, GT: 25 };
  const players = Object.entries(sizes).flatMap(([id, count]) => {
    const squad = availablePlayers({ id }, []);
    assert.equal(squad.length, count, id);
    assert.ok(squad.every(p => p.id && p.name && p.country && p.role && p.team === id));
    return squad;
  });
  assert.equal(new Set(players.map(p => p.id)).size, 249);
  assert.equal(new Set(players.map(p => p.name)).size, 249);
  assert.ok(!players.some(p => p.name === 'Liam Livingstone'));
  assert.equal(players.find(p => p.name === 'Matheesha Pathirana').team, 'MI');
  assert.equal(players.find(p => p.name === 'Nahid Rana').team, 'RR');
  assert.ok(!players.some(p => p.name === 'Mitch Marsh'));
});

test('Roulette builds a unique XI allowing each franchise up to twice', () => {
  const draw = drawFranchises();
  assert.equal(draw.length, 11);
  const counts = new Map();
  for (let i = 0; i < draw.length; i++) {
    const id = draw[i].id;
    counts.set(id, (counts.get(id) ?? 0) + 1);
    assert.ok(counts.get(id) <= 2, `${id} appeared more than twice`);
    if (i > 0) assert.notEqual(id, draw[i - 1].id, `${id} appeared consecutively`);
  }
  const picks = [];
  for (const team of draw) {
    const options = availablePlayers(team, picks);
    assert.ok(options.length);
    assert.ok(options.every(p => p.team === team.id && !picks.some(old => old.id === p.id)));
    if (picks.length >= 4) assert.ok(options.every(p => !isOverseasPlayer(p)));
    picks.push(options.find(p => isOverseasPlayer(p)) ?? options[0]);
  }
  assert.equal(picks.filter(p => isOverseasPlayer(p)).length, 4);
  assert.equal(new Set(picks.map(p => p.id)).size, 11);
});
