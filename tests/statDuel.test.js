import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { drawStatDuel, formatStatQuestion, publicQuestion, scoreOverUnder, STAT_DUEL_TIMER_MS } from '../src/features/mini-games/stat-duel/statDuel.js';
import { createSeededRng } from '../src/features/mini-games/shared/utils/seededRandom.js';

const players = JSON.parse(fs.readFileSync('public/data/ipl-mini-games.json', 'utf8')).players;

test('drawStatDuel produces 7 unique players with valid targets never equal to actual value', () => {
  const rng = createSeededRng('stat-duel-seed');
  for (let i = 0; i < 30; i++) {
    const qs = drawStatDuel(players, { rounds: 7, rng });
    assert.equal(qs.length, 7);
    assert.equal(new Set(qs.map(q => q.id)).size, 7);
    for (const q of qs) {
      assert.ok(q.target > 0);
      assert.notEqual(q.target, q.value, `${q.name} ${q.stat} target equals value`);
      assert.equal(q.answer, q.value > q.target ? 'over' : 'under');
      assert.ok(formatStatQuestion(q).includes('?'));
      const pub = publicQuestion(q);
      assert.equal('value' in pub, false);
      assert.equal('answer' in pub, false);
    }
  }
});

test('scoreOverUnder awards 75 + speed bonus (max 100) for right answer and 0 for wrong or timeout', () => {
  assert.equal(scoreOverUnder('over', 'over', STAT_DUEL_TIMER_MS, STAT_DUEL_TIMER_MS), 100);
  assert.equal(scoreOverUnder('over', 'over', 0, STAT_DUEL_TIMER_MS), 75);
  assert.equal(scoreOverUnder('under', 'over', STAT_DUEL_TIMER_MS, STAT_DUEL_TIMER_MS), 0);
  assert.equal(scoreOverUnder(null, 'over', STAT_DUEL_TIMER_MS, STAT_DUEL_TIMER_MS), 0);
});
