import { getEligiblePlayersForStat, getPlayerStatValue, STAT_KEYS } from './statCategories.js';
import { shuffleWithRng } from '../../shared/utils/seededRandom.js';

export function evaluateComparison(leftPlayer, rightPlayer, statKey, guess) {
  const leftVal = getPlayerStatValue(leftPlayer, statKey);
  const rightVal = getPlayerStatValue(rightPlayer, statKey);
  if (leftVal === null || rightVal === null || leftVal === rightVal) {
    return { valid: false, correct: false, leftVal, rightVal };
  }
  const actual = rightVal > leftVal ? 'higher' : 'lower';
  return { valid: true, correct: guess === actual, actual, leftVal, rightVal };
}

export function pickNextOpponent(players, leftPlayer, statKey, recentIds, rng, round = 0) {
  const leftVal = getPlayerStatValue(leftPlayer, statKey);
  if (leftVal === null) return null;
  const eligible = getEligiblePlayersForStat(players, statKey).filter((p) => {
    if (p.id === leftPlayer.id) return false;
    const v = getPlayerStatValue(p, statKey);
    return v !== null && v !== leftVal;
  });
  if (eligible.length === 0) return null;

  const recentSet = new Set(recentIds);
  const fresh = eligible.filter((p) => !recentSet.has(p.id));
  const pool = fresh.length > 0 ? fresh : eligible;

  // Ramp difficulty: early rounds favor superstars & wider stat gaps; late rounds favor closer stats.
  const gap = (p) => Math.abs(getPlayerStatValue(p, statKey) - leftVal) / Math.max(Math.abs(leftVal), 1);
  let tiered = pool;
  if (round < 5) {
    const wideStars = pool.filter((p) => (p.m || 0) >= 80 && gap(p) >= 0.25);
    const wide = wideStars.length ? wideStars : pool.filter((p) => gap(p) >= 0.2);
    if (wide.length) tiered = wide;
  } else if (round >= 12) {
    const close = pool.filter((p) => gap(p) <= 0.3);
    if (close.length) tiered = close;
  }

  // Balance higher and lower choices
  const wantHigher = rng() >= 0.5;
  const directional = tiered.filter((p) => {
    const v = getPlayerStatValue(p, statKey);
    return wantHigher ? v > leftVal : v < leftVal;
  });
  const finalPool = directional.length > 0 ? directional : tiered;
  return finalPool[Math.floor(rng() * finalPool.length)];
}

export function createNextQuestion(players, prevPlayer, category, recentIds, rng, round = 0) {
  const candidateStats = category === 'mixed' ? shuffleWithRng(STAT_KEYS, rng) : [category];

  for (const statKey of candidateStats) {
    const eligible = getEligiblePlayersForStat(players, statKey);
    if (eligible.length < 2) continue;

    let left = prevPlayer;
    if (!left || getPlayerStatValue(left, statKey) === null || !eligible.some((p) => p.id === left.id)) {
      const recentSet = new Set(recentIds);
      const fresh = eligible.filter((p) => !recentSet.has(p.id));
      const basePool = fresh.length > 0 ? fresh : eligible;
      const stars = round < 5 ? basePool.filter((p) => (p.m || 0) >= 80) : basePool;
      const pool = stars.length > 0 ? stars : basePool;
      left = pool[Math.floor(rng() * pool.length)];
    }

    const right = pickNextOpponent(players, left, statKey, recentIds, rng, round);
    if (left && right) {
      return { left, right, statKey };
    }
  }
  return null;
}

