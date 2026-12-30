import { isPopularPlayer } from '../higher-or-lower/engine/statCategories.js';

export const STAT_LADDER_ROUNDS = 5;
export const STAT_LADDER_TIMER_MS = 15_000;

export const LADDER_GOALS = [
  { id: 'r', stat: 'r', mode: 'over', label: '16,500 Runs', unit: 'runs', target: 16_500, pool: p => (p.r || 0) >= 1500 },
  { id: 'f6', stat: 'f6', mode: 'over', label: '650 Sixes', unit: 'sixes', target: 650, pool: p => (p.f6 || 0) >= 50 },
  { id: 'w', stat: 'w', mode: 'over', label: '475 Wickets', unit: 'wickets', target: 475, pool: p => (p.w || 0) >= 40 },
  { id: 'f4', stat: 'f4', mode: 'over', label: '1,500 Fours', unit: 'fours', target: 1500, pool: p => (p.f4 || 0) >= 120 },
  { id: 'c50', stat: 'c50', mode: 'over', label: '110 Fifties', unit: 'fifties', target: 110, pool: p => (p.c50 || 0) >= 10 },
  { id: 'm', stat: 'm', mode: 'over', label: '625 Matches', unit: 'matches', target: 625, pool: p => (p.m || 0) >= 60 },
  { id: 'm_under', stat: 'm', mode: 'under', label: 'Under 540 Matches', unit: 'matches', target: 540, pool: p => (p.m || 0) >= 60 },
];

export const ladderGoalHit = (total, goal) =>
  goal?.mode === 'under' ? total <= goal.target : total >= goal.target;

export const ladderTimeoutPoints = (cards, goal) =>
  goal?.mode === 'under' ? Math.max(0, ...cards.map(c => c.value || 0)) : 0;

function shuffle(list, rng) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const stripCard = (p, stat) => ({
  id: p.id,
  name: p.name,
  country: p.country || '',
  role: p.role || '',
  image: p.image?.startsWith('data:image/svg+xml') ? undefined : (p.image || ''),
  value: p[stat] || 0,
});

export function drawStatLadder(players, { rounds = STAT_LADDER_ROUNDS, rng = Math.random, previousGoalId = null } = {}) {
  const popular = players.filter(isPopularPlayer);
  const candidates = LADDER_GOALS.filter(g => popular.filter(g.pool).length >= rounds * 4);
  const nonRepeat = candidates.filter(g => g.id !== previousGoalId);
  const poolGoals = nonRepeat.length ? nonRepeat : candidates;
  const chosenGoal = poolGoals[Math.floor(rng() * poolGoals.length)];

  // Sort by the goal stat and draw 4 players from each distinct tier so every choice is close.
  const statKey = chosenGoal.stat || chosenGoal.id;
  const sorted = popular.filter(chosenGoal.pool).sort((a, b) => (a[statKey] || 0) - (b[statKey] || 0));
  const seg = Math.floor(sorted.length / rounds);
  const tierOrder = shuffle(Array.from({ length: rounds }, (_, i) => i), rng);
  const rungs = tierOrder.map((t, i) => {
    const lo = t * seg;
    const hi = t === rounds - 1 ? sorted.length : (t + 1) * seg;
    const slice = shuffle(sorted.slice(lo, hi), rng).slice(0, 4).map(p => stripCard(p, statKey));
    return { round: i, cards: slice };
  });
  return {
    goal: { id: chosenGoal.id, mode: chosenGoal.mode || 'over', label: chosenGoal.label, unit: chosenGoal.unit, target: chosenGoal.target },
    rungs,
  };
}

// Keep individual stat values server-side until results.
export function publicStatLadderRound(round) {
  return {
    round: round.round,
    cards: round.cards.map(({ value: _value, ...rest }) => rest),
  };
}

export function formatLadderValue(value) {
  return Number(value || 0).toLocaleString('en-IN');
}
