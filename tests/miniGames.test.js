import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GRID_CATEGORY_BY_ID } from '../src/features/mini-games/cricket-grid/engine/gridCategories.js';
import {
  generateValidGrid,
  getCellValidPlayers,
  hasDistinctNineSolution,
  validateGridGuess,
} from '../src/features/mini-games/cricket-grid/engine/gridGenerator.js';
import { createNextQuestion, evaluateComparison } from '../src/features/mini-games/higher-or-lower/engine/comparisonEngine.js';
import { getEligiblePlayersForStat, getPlayerStatValue } from '../src/features/mini-games/higher-or-lower/engine/statCategories.js';
import { createSeededRng, getIstDateKey } from '../src/features/mini-games/shared/utils/seededRandom.js';
import { readStorageJson } from '../src/features/mini-games/shared/utils/storage.js';

const dataset = JSON.parse(fs.readFileSync('public/data/ipl-mini-games.json', 'utf8'));
const players = dataset.players;

test('dataset metadata & verified stats integrity', () => {
  assert.equal(dataset.meta.version, 'ipl-cricsheet-v1');
  assert.match(dataset.meta.source, /Cricsheet/i);
  assert.ok(dataset.meta.matchesProcessed >= 1000);
  assert.ok(players.length >= 700);
  const virat = players.find((p) => /virat kohli/i.test(p.name));
  assert.ok(virat);
  assert.ok(virat.teams.includes('RCB'));
  assert.ok(virat.r > 7000);
});

test('Cricket Grid: deterministic daily generation with 9-distinct-player solvability', () => {
  const g1 = generateValidGrid(players, 'grid:2026-12-10:ipl-cricsheet-v1');
  const g2 = generateValidGrid(players, 'grid:2026-12-10:ipl-cricsheet-v1');
  assert.deepEqual(g1, g2);

  const cellCandidates = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const rowCat = GRID_CATEGORY_BY_ID.get(g1.rows[r].id);
      const colCat = GRID_CATEGORY_BY_ID.get(g1.cols[c].id);
      const valid = getCellValidPlayers(players, rowCat, colCat);
      assert.ok(valid.length >= 1, `Cell ${r},${c} has no valid players`);
      cellCandidates.push(valid.map((p) => p.id));
    }
  }
  assert.equal(hasDistinctNineSolution(cellCandidates), true);
});

test('Cricket Grid: answer validation & duplicate player prevention', () => {
  const csk = GRID_CATEGORY_BY_ID.get('team_CSK');
  const ind = GRID_CATEGORY_BY_ID.get('nat_IND');
  const dhoni = players.find((p) => /dhoni/i.test(p.name));
  assert.ok(dhoni);
  assert.equal(validateGridGuess(dhoni, csk, ind, []).valid, true);
  assert.equal(validateGridGuess(dhoni, csk, ind, [dhoni.id]).valid, false);
  const aus = GRID_CATEGORY_BY_ID.get('nat_AUS');
  assert.equal(validateGridGuess(dhoni, csk, aus, []).valid, false);
});

test('Higher or Lower: comparison rules, missing & equal values', () => {
  const p1 = { id: 'a', name: 'A', r: 5000, m: 100 };
  const p2 = { id: 'b', name: 'B', r: 3000, m: 100 };
  const pEq = { id: 'c', name: 'C', r: 5000, m: 100 };
  const pMissing = { id: 'd', name: 'D', m: 20 };

  assert.equal(evaluateComparison(p1, p2, 'r', 'lower').correct, true);
  assert.equal(evaluateComparison(p1, p2, 'r', 'higher').correct, false);
  assert.equal(evaluateComparison(p1, pEq, 'r', 'higher').valid, false);
  assert.equal(getPlayerStatValue(pMissing, 'r'), null);
  assert.equal(evaluateComparison(p1, pMissing, 'r', 'lower').valid, false);

  const rng = createSeededRng('hol:2026-12-10:ipl-cricsheet-v1');
  const q = createNextQuestion(players, null, 'mixed', [], rng);
  assert.ok(q && q.left && q.right);
  assert.notEqual(q.left.id, q.right.id);
  assert.notEqual(getPlayerStatValue(q.left, q.statKey), getPlayerStatValue(q.right, q.statKey));
  assert.ok(getEligiblePlayersForStat(players, 'sr').every((p) => p.sr !== undefined));
});

test('IST date key & corrupted storage fallback', () => {
  // 2026-12-10T18:40:00Z is 2026-12-11T00:10:00+05:30 in IST
  assert.equal(getIstDateKey(Date.parse('2026-12-10T18:40:00Z')), '2026-12-11');
  assert.deepEqual(readStorageJson('missing_key', { ok: true }), { ok: true });
});

