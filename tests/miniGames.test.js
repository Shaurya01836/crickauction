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
import { buildCareerClues, getCareerPathPool } from '../src/features/mini-games/career-path/engine/careerPathEngine.js';
import { createOddOneOutQuestion } from '../src/features/mini-games/odd-one-out/engine/oddOneOutEngine.js';
import { createAdvanceScheduler } from '../src/features/mini-games/shared/utils/advanceTimer.js';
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

test('Dinesh Karthik and KB Arun Karthik are separated by Cricsheet ID', () => {
  const dinesh = players.find((p) => p.name === 'Dinesh Karthik');
  const arun = players.find((p) => p.name === 'KB Arun Karthik');
  assert.ok(dinesh, 'Dinesh Karthik record must exist');
  assert.ok(arun, 'KB Arun Karthik record must exist');
  assert.notEqual(dinesh.id, arun.id);
  assert.equal(dinesh.m, 257);
  assert.equal(dinesh.f6, 161);
  assert.equal(arun.m, 17);
  assert.equal(arun.r, 51);
});

test('Career Path hints distinguish batting position and all-rounder discipline', () => {
  const pool = getCareerPathPool(players);
  for (const [name, label] of [
    ['Shikhar Dhawan', 'Top-order Batter'], ['David Miller', 'Middle-order Batter'],
    ['Tim David', 'Lower-middle-order Batter'], ['Glenn Maxwell', 'Batting All-Rounder'],
    ['Axar Patel', 'Spin Bowling All-Rounder'], ['Dwayne Bravo', 'Pace Bowling All-Rounder'],
  ]) {
    const player = pool.find(p => p.name === name);
    assert.equal(buildCareerClues(player)[0].value, label + ' · ' + player.country);
  }
  for (const player of pool.filter(p => ['Batsman', 'All-Rounder'].includes(p.role))) {
    assert.notEqual(buildCareerClues(player)[0].value, player.role + ' · ' + player.country, player.name);
  }
});

test('Bowling hints preserve grid eligibility and fall back for unknown bowlers', () => {
  const bowlers = getCareerPathPool(players).filter(p => p.role === 'Bowler');
  const hint = p => buildCareerClues(p)[0].value;
  assert.equal(hint(bowlers.find(p => p.name === 'Bhuvneshwar Kumar')), 'Pacer · IND');
  assert.equal(hint(bowlers.find(p => p.name === 'Kuldeep Yadav')), 'Spinner · IND');
  assert.equal(hint({ name: 'Unknown', role: 'Bowler', country: 'IND' }), 'Bowler · IND');
  for (const player of bowlers) {
    assert.match(hint(player), /^(Pacer|Spinner) · /, player.name);
    assert.ok(GRID_CATEGORY_BY_ID.get('role_Bowler').match(player));
  }
});

test('Cricket Grid: Wicketkeeper role spelling variants match Wicket-Keeper clue (Aditya Tare)', () => {
  const wkCat = GRID_CATEGORY_BY_ID.get('role_Wicket-Keeper');
  const miCat = GRID_CATEGORY_BY_ID.get('team_MI');
  const tare = players.find((p) => p.name === 'Aditya Tare');
  assert.ok(tare, 'Aditya Tare must exist');
  assert.equal(tare.role, 'Wicket-Keeper');
  assert.equal(validateGridGuess(tare, miCat, wkCat, []).valid, true);
  assert.equal(wkCat.match({ role: 'Wicket-Keeper' }), true);
  assert.equal(wkCat.match({ role: 'Wicketkeeper' }), true);
  assert.equal(GRID_CATEGORY_BY_ID.get('role_Batsman').match({ role: 'Batter' }), true);
});

test('Mini-games dataset has no duplicate player images and separates Yuvraj, Yudhvir, and Yashpal Singh', () => {
  const seenImages = new Map();
  for (const p of players) {
    if (!p.image) continue;
    assert.equal(seenImages.has(p.image), false, `Duplicate image ${p.image} for ${p.name} and ${seenImages.get(p.image)}`);
    seenImages.set(p.image, p.name);
  }
  const yuvrajs = players.filter((p) => p.name === 'Yuvraj Singh');
  assert.equal(yuvrajs.length, 1);
  assert.ok(players.some((p) => p.name === 'Yashpal Singh'));
  assert.ok(players.some((p) => /yudhvir/i.test(p.name) && p.name !== 'Yuvraj Singh'));
});

test('Cricket Grid: AB de Villiers matches South Africa × RCB and normalizes RSA alias', () => {
  const saCat = GRID_CATEGORY_BY_ID.get('nat_SA');
  const rcbCat = GRID_CATEGORY_BY_ID.get('team_RCB');
  const abd = players.find((p) => p.name === 'AB de Villiers');
  assert.ok(abd, 'AB de Villiers must exist');
  assert.equal(validateGridGuess(abd, saCat, rcbCat, []).valid, true);
  assert.equal(saCat.match({ country: 'RSA' }), true);
  assert.equal(saCat.match({ country: 'SA' }), true);
});

test('Cricket Grid: Nathan Ellis and Spencer Johnson both pass CSK × Australia', () => {
  const cskCat = GRID_CATEGORY_BY_ID.get('team_CSK');
  const ausCat = GRID_CATEGORY_BY_ID.get('nat_AUS');
  const ellis = players.find((p) => p.name === 'Nathan Ellis');
  const johnson = players.find((p) => p.name === 'Spencer Johnson');
  assert.ok(ellis, 'Nathan Ellis must exist');
  assert.ok(johnson, 'Spencer Johnson must exist');
  assert.equal(ellis.country, 'AUS');
  assert.equal(johnson.country, 'AUS');
  assert.equal(validateGridGuess(ellis, cskCat, ausCat, []).valid, true);
  assert.equal(validateGridGuess(johnson, cskCat, ausCat, []).valid, true);
});

test('Career runs exclude Super Over deliveries (Rohit 7,329 and Dinesh Karthik 4,842)', () => {
  const rohit = players.find((p) => p.name === 'Rohit Sharma');
  const dk = players.find((p) => p.name === 'Dinesh Karthik');
  assert.ok(rohit && dk);
  assert.equal(rohit.r, 7329);
  assert.equal(dk.r, 4842);
});

test('Generated dataset normalizes RSA/Wicketkeeper/Batter, separates Finn/Fabian Allen, and fills matched overseas countries', () => {
  assert.equal(players.some((p) => p.country === 'RSA'), false);
  assert.equal(players.some((p) => p.role === 'Wicketkeeper' || p.role === 'Batter'), false);
  assert.equal(players.filter((p) => !p.id.startsWith('cs_') && !p.country).length, 0);
  const finn = players.find((p) => p.name === 'Finn Allen');
  const fabian = players.find((p) => p.name === 'Fabian Allen');
  assert.ok(finn && fabian);
  assert.equal(finn.country, 'NZ');
  assert.equal(fabian.country, 'WI');
  assert.equal(players.find((p) => p.name === 'Josh Hazlewood')?.country, 'AUS');
  assert.equal(players.find((p) => p.name === 'Dwayne Bravo')?.country, 'WI');
  assert.equal(players.find((p) => p.name === 'Brendon McCullum')?.country, 'NZ');
  assert.equal(players.find((p) => p.name === 'Sam Curran')?.country, 'ENG');
});

test('Career Path engine selects multi-franchise players and builds 3 progressive clues', () => {
  const pool = getCareerPathPool(players);
  assert.ok(pool.length >= 100);
  assert.ok(pool.every((p) => p.teams.length >= 2 && p.country));
  const dk = pool.find((p) => p.name === 'Dinesh Karthik');
  assert.ok(dk);
  assert.deepEqual(dk.yrs, [2008, 2024]);
  const clues = buildCareerClues(dk);
  assert.equal(clues.length, 3);
  assert.match(clues[0].value, /Wicket-Keeper/);
  assert.match(clues[1].value, /2008 – 2024/);
  assert.equal(clues[2].label, 'Name Hint');
  assert.equal(clues[2].value, '__n__h __r___k');
  assert.equal(/[A-Za-z]{2}/.test(clues[2].value), false, 'Masked hint must not expose 2+ adjacent letters');
});

test('Odd One Out engine picks 3 team players and 1 non-team player', () => {
  const rng = createSeededRng('ooo:test:1');
  const q = createOddOneOutQuestion(players, [], rng);
  assert.ok(q && q.team && q.options.length === 4);
  const insiders = q.options.filter((p) => p.teams.includes(q.team));
  const outsiders = q.options.filter((p) => !p.teams.includes(q.team));
  assert.equal(insiders.length, 3);
  assert.equal(outsiders.length, 1);
  assert.equal(outsiders[0].id, q.oddPlayerId);
});

test('Advance scheduler cancels pending callback when cleared on reset or category change', () => {
  const timers = new Map();
  let nextId = 1;
  const fakeSet = (fn) => {
    const id = nextId++;
    timers.set(id, fn);
    return id;
  };
  const fakeClear = (id) => {
    timers.delete(id);
  };

  const scheduler = createAdvanceScheduler(fakeSet, fakeClear);
  let fired = false;
  scheduler.schedule(() => { fired = true; }, 900);
  assert.equal(timers.size, 1);
  scheduler.clear();
  assert.equal(timers.size, 0);
  assert.equal(fired, false);
});

