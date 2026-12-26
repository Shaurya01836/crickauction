export const STAT_LADDER_ROUNDS = 5;
export const STAT_LADDER_TIMER_MS = 15_000;

export const LADDER_GOALS = [
  { id: 'r', label: '20,000 Runs', unit: 'runs', target: 20_000, pool: p => (p.r || 0) >= 1500 },
  { id: 'f6', label: '600 Sixes', unit: 'sixes', target: 600, pool: p => (p.f6 || 0) >= 50 },
  { id: 'w', label: '500 Wickets', unit: 'wickets', target: 500, pool: p => (p.w || 0) >= 40 },
  { id: 'f4', label: '1,500 Fours', unit: 'fours', target: 1500, pool: p => (p.f4 || 0) >= 120 },
  { id: 'm', label: '650 Matches', unit: 'matches', target: 650, pool: p => (p.m || 0) >= 60 },
];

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
  const candidates = LADDER_GOALS.filter(g => players.filter(g.pool).length >= rounds * 4);
  const nonRepeat = candidates.filter(g => g.id !== previousGoalId);
  const poolGoals = nonRepeat.length ? nonRepeat : candidates;
  const chosenGoal = poolGoals[Math.floor(rng() * poolGoals.length)];

  const qualified = shuffle(players.filter(chosenGoal.pool), rng);
  const picked = qualified.slice(0, rounds * 4);
  const rungs = [];
  for (let i = 0; i < rounds; i++) {
    const slice = picked.slice(i * 4, i * 4 + 4).map(p => stripCard(p, chosenGoal.id));
    rungs.push({ round: i, cards: slice });
  }
  return {
    goal: { id: chosenGoal.id, label: chosenGoal.label, unit: chosenGoal.unit, target: chosenGoal.target },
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
