import { shuffleWithRng } from '../shared/utils/seededRandom.js';

export const STAT_DUEL_ROUNDS = 7;
export const STAT_DUEL_TIMER_MS = 12_000;

export const STAT_CATEGORIES = [
  { key: 'r',    label: 'Career Runs',     unit: 'runs',  minMatches: 60,  roundTo: 100 },
  { key: 'f6',   label: 'Career Sixes',    unit: 'sixes', minMatches: 60,  roundTo: 10 },
  { key: 'f4',   label: 'Career Fours',    unit: 'fours', minMatches: 60,  roundTo: 20 },
  { key: 'w',    label: 'Career Wickets',  unit: 'wkts',  minMatches: 40,  roundTo: 5,   requireMin: 30 },
  { key: 'm',    label: 'Matches Played',  unit: 'mats',  minMatches: 60,  roundTo: 10 },
  { key: 'c50',  label: 'Career Fifties',  unit: '50s',   minMatches: 60,  roundTo: 5,   requireMin: 10 },
  { key: 'hs',   label: 'Highest Score',   unit: 'runs',  minMatches: 50,  roundTo: 5,   requireMin: 50 },
  { key: 'sr',   label: 'Strike Rate',     unit: 'SR',    minMatches: 60,  roundTo: 5,   requireMin: 100, decimals: 1 },
  { key: 'econ', label: 'Bowling Economy', unit: 'econ',  minMatches: 45,  roundTo: 0.2, requireMin: 4, maxVal: 11, requireWkts: 30, decimals: 2 },
];

export function formatStatQuestion(q) {
  const target = q.decimals ? Number(q.target.toFixed(q.decimals === 2 ? 1 : 0)) : q.target;
  switch (q.stat) {
    case 'r': return `More than ${target.toLocaleString('en-IN')} career IPL runs?`;
    case 'f6': return `More than ${target} IPL sixes?`;
    case 'f4': return `More than ${target} IPL fours?`;
    case 'w': return `More than ${target} IPL wickets?`;
    case 'm': return `More than ${target} IPL matches played?`;
    case 'c50': return `More than ${target} IPL fifties?`;
    case 'hs': return `Highest IPL score above ${target}?`;
    case 'sr': return `Career strike rate above ${target}?`;
    case 'econ': return `Bowling economy above ${target}?`;
    default: return `More than ${target} ${q.unit}?`;
  }
}

export function formatStatValue(q, value = q.value) {
  if (q.stat === 'r') return `${Math.round(value).toLocaleString('en-IN')} runs`;
  if (q.stat === 'sr') return `${Number(value).toFixed(1)} SR`;
  if (q.stat === 'econ') return `${Number(value).toFixed(2)} econ`;
  return `${Math.round(value)} ${q.unit}`;
}

export function makeTarget(actual, cat, rng = Math.random, gapMin = 0.08, gapSpan = 0.18) {
  const goAbove = rng() < 0.5;
  const pct = gapMin + rng() * gapSpan;
  const raw = goAbove ? actual * (1 + pct) : actual * (1 - pct);
  let target = Math.round(raw / cat.roundTo) * cat.roundTo;
  if (cat.decimals) target = Number(target.toFixed(2));
  if (target <= 0) target = cat.roundTo;
  if (target === actual) {
    target = Number((actual + (goAbove ? cat.roundTo : -cat.roundTo)).toFixed(2));
    if (target <= 0) target = actual + cat.roundTo;
  }
  return target;
}

function eligiblePlayers(players, cat, exclude) {
  return players.filter(p => {
    if (!p || exclude.has(p.id)) return false;
    const value = p[cat.key];
    if (!Number.isFinite(value) || value <= 0) return false;
    if ((p.m || 0) < cat.minMatches) return false;
    if (cat.requireMin != null && value < cat.requireMin) return false;
    if (cat.maxVal != null && value > cat.maxVal) return false;
    if (cat.requireWkts != null && (p.w || 0) < cat.requireWkts) return false;
    return true;
  });
}

export function createStatDuelQuestion(players, recentIds = [], rng = Math.random, round = 0) {
  const recent = new Set(recentIds);
  const cats = shuffleWithRng(STAT_CATEGORIES, rng);
  const [gapMin, gapSpan, minM] = round < 5 ? [0.20, 0.15, 100] : round < 12 ? [0.10, 0.12, 0] : [0.05, 0.09, 0];
  for (const cat of cats) {
    const basePool = eligiblePlayers(players, cat, recent);
    if (!basePool.length) continue;
    const tiered = minM ? basePool.filter(p => (p.m || 0) >= minM) : basePool;
    const pool = tiered.length ? tiered : basePool;
    const picked = pool[Math.floor(rng() * pool.length)];
    const actual = picked[cat.key];
    const target = makeTarget(actual, cat, rng, gapMin, gapSpan);
    return {
      id: picked.id,
      name: picked.name,
      country: picked.country || '',
      role: picked.role || '',
      image: picked.image || '',
      stat: cat.key,
      label: cat.label,
      unit: cat.unit,
      decimals: cat.decimals || 0,
      value: actual,
      target,
      answer: actual > target ? 'over' : 'under',
    };
  }
  return null;
}

export function drawStatDuel(players, { rounds = STAT_DUEL_ROUNDS, rng = Math.random } = {}) {
  const usedIds = new Set();
  const cats = shuffleWithRng(STAT_CATEGORIES, rng);
  const questions = [];

  for (let i = 0; i < rounds; i++) {
    const cat = cats[i % cats.length];
    const pool = eligiblePlayers(players, cat, usedIds);
    if (!pool.length) continue;
    const picked = pool[Math.floor(rng() * pool.length)];
    usedIds.add(picked.id);
    const actual = picked[cat.key];
    const target = makeTarget(actual, cat, rng);
    questions.push({
      id: picked.id,
      name: picked.name,
      country: picked.country || '',
      role: picked.role || '',
      image: picked.image || '',
      stat: cat.key,
      label: cat.label,
      unit: cat.unit,
      decimals: cat.decimals || 0,
      value: actual,
      target,
      answer: actual > target ? 'over' : 'under',
    });
  }
  return questions;
}

export function scoreOverUnder(guess, answer, timeLeftMs = 0, totalMs = STAT_DUEL_TIMER_MS) {
  if (guess !== 'over' && guess !== 'under') return 0;
  if (guess !== answer) return 0;
  const clamped = Math.max(0, Math.min(totalMs, timeLeftMs));
  return 75 + Math.round((clamped / totalMs) * 25);
}

export function publicQuestion(q) {
  const { value: _, answer: __, ...safe } = q;
  return safe;
}
