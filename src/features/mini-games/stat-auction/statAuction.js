import { shuffleWithRng } from '../shared/utils/seededRandom.js';

export const STAT_AUCTION_ROUNDS = 5;
export const PURSE = 40;

export function budget(draw, picks, index) {
  const remaining = picks.reduce((cash, pick, i) =>
    pick ? cash - draw[i].cards[pick.slot].price : cash, PURSE);
  const reserve = draw.slice(index + 1).reduce((sum, round) =>
    sum + Math.min(...round.cards.map(c => c.price)), 0);
  const limit = remaining - reserve;
  return { remaining, limit };
}

export function autoPick(round, limit) {
  const slots = round.cards.map((_, i) => i).filter(i => round.cards[i].price <= limit);
  return slots[Math.floor(Math.random() * slots.length)];
}

export const STAT_AUCTION_TIMER_MS = 20_000;
export const STAT_AUCTION_RANK_POINTS = [100, 70, 40, 15];

export const STAT_AUCTION_CATEGORIES = [
  { key: 'r',    label: 'Most Runs',      unit: 'runs',  minMatches: 60, minVal: 500, lowerBetter: false },
  { key: 'f6',   label: 'Most Sixes',     unit: 'sixes', minMatches: 60, minVal: 30,  lowerBetter: false },
  { key: 'f4',   label: 'Most Fours',     unit: 'fours', minMatches: 60, minVal: 50,  lowerBetter: false },
  { key: 'w',    label: 'Most Wickets',   unit: 'wkts',  minMatches: 50, minVal: 40,  lowerBetter: false },
  { key: 'c50',  label: 'Most Fifties',   unit: '50s',   minMatches: 60, minVal: 5,   lowerBetter: false },
  { key: 'hs',   label: 'Highest Score',  unit: 'runs',  minMatches: 60, minVal: 50,  lowerBetter: false },
  { key: 'sr',   label: 'Best Strike Rate', unit: 'SR',  minMatches: 60, minVal: 110, lowerBetter: false, decimals: 1 },
  { key: 'econ', label: 'Best Economy',   unit: 'econ',  minMatches: 50, minVal: 5.5, maxVal: 10.5, requireWkts: 40, lowerBetter: true, decimals: 2 },
  { key: 'm',    label: 'Most Matches',   unit: 'mats',  minMatches: 60, minVal: 60,  lowerBetter: false },
];

export function formatStatAuctionValue(round, value) {
  if (round.stat === 'r') return `${Math.round(value).toLocaleString('en-IN')} runs`;
  if (round.stat === 'sr') return `${Number(value).toFixed(1)} SR`;
  if (round.stat === 'econ') return `${Number(value).toFixed(2)} econ`;
  return `${Math.round(value)} ${round.unit}`;
}

const pre2020Icons = new Set([
  'p_1045', // Sachin Tendulkar
  'p_1009', // Virender Sehwag
  'p_1033', // Yuvraj Singh
  'p_1068', // Gautam Gambhir
  'p_1087', // Rahul Dravid
  'p_1003', // Lasith Malinga
  'p_1042', // Brendon McCullum
  'p_1040', // Shane Warne
  'p_1026', // Adam Gilchrist
  'p_1057', // Jacques Kallis
  'p_1010', // Muttiah Muralitharan
  'p_1063', // Kumar Sangakkara
  'cs_d18f9182', // Mahela Jayawardene
  'cs_91a4a398', // Zaheer Khan
  'p_1073', // Irfan Pathan
  'p_1028', // Yusuf Pathan
  'p_1043', // Mitchell Johnson
  'p_1017', // Ashish Nehra
]);

const excluded = new Set([
  'p_1126', // Mandeep Singh
  'p_1141', // Saurabh Tiwary
  'p_1081', // Dhawal Kulkarni
  'cs_119678fd', // Karn Sharma
  'v2018_118', // Shahbaz Nadeem
  'p_1058', // Moises Henriques
  'cs_dcf81436', // Siddarth Kaul
  'p_255', // Shreyas Gopal
  'p_1138', // Varun Aaron
]);

export function drawStatAuctionBattle(players, { rounds = STAT_AUCTION_ROUNDS, rng = Math.random, previous = [] } = {}) {
  const recent = new Set(previous.flatMap(round => round.cards.map(card => card.id)));
  const roster = players.filter(p => p && !excluded.has(p.id) && (p.yrs?.[1] >= 2020 || pre2020Icons.has(p.id)));
  const usedIds = new Set();
  const cats = shuffleWithRng(STAT_AUCTION_CATEGORIES, rng);
  // Five minimum purchases cost ₹37 Cr. Managers decide where to spend the extra ₹3 Cr.
  const floors = shuffleWithRng([5, 7, 8, 8, 9], rng);
  // One bargain pair and one premium pair. The best five picks always cost exactly ₹40 Cr.
  const triples = rng() < 0.5 ? 2 : 1;
  const pairGap = 3 - triples;
  const premiums = shuffleWithRng([
    [0, 0, pairGap, pairGap], [pairGap, pairGap, 0, 0],
    [1, 1, 1, 0], [0, 0, 0, 0], triples === 2 ? [1, 1, 1, 0] : [0, 0, 0, 0],
  ], rng);
  const draw = [];

  for (let i = 0; i < Math.min(rounds, STAT_AUCTION_ROUNDS); i++) {
    const cat = cats[i % cats.length];
    const pool = roster.filter(p => {
      if (usedIds.has(p.id)) return false;
      const val = p[cat.key];
      if (!Number.isFinite(val) || val <= 0) return false;
      if ((p.m || 0) < cat.minMatches) return false;
      if (cat.minVal != null && val < cat.minVal) return false;
      if (cat.maxVal != null && val > cat.maxVal) return false;
      if (cat.requireWkts != null && (p.w || 0) < cat.requireWkts) return false;
      return true;
    });
    if (pool.length < 4) continue;

    // Keep one random player per displayed value, then compare neighbours.
    const shuffled = shuffleWithRng(pool, rng);
    const distinct = list => new Map(list.map(p => [p[cat.key].toFixed(cat.decimals || 0), p]));
    let unique = distinct(shuffled.filter(p => !recent.has(p.id)));
    if (unique.size < 4) unique = distinct(shuffled);
    const ranked = [...unique.values()].sort((a, b) =>
      cat.lowerBetter ? a[cat.key] - b[cat.key] : b[cat.key] - a[cat.key]);
    if (ranked.length < 4) continue;
    const close = [];
    let closest = 0;
    let smallestGap = Infinity;
    for (let j = 0; j <= ranked.length - 4; j++) {
      const a = ranked[j][cat.key], b = ranked[j + 3][cat.key];
      const gap = Math.abs(a - b) / Math.max(a, b);
      if (gap <= 0.2) close.push(j);
      if (gap < smallestGap) {
        closest = j;
        smallestGap = gap;
      }
    }
    const start = close.length ? close[Math.floor(rng() * close.length)] : closest;
    const chosen = ranked.slice(start, start + 4);
    for (const p of chosen) usedIds.add(p.id);

    draw.push({
      stat: cat.key,
      label: cat.label,
      unit: cat.unit,
      lowerBetter: Boolean(cat.lowerBetter),
      decimals: cat.decimals || 0,
      cards: shuffleWithRng(chosen.map((p, rank) => ({
        id: p.id,
        name: p.name,
        country: p.country || '',
        role: p.role || '',
        team: p.teams?.[p.teams.length - 1] || '',
        image: p.image || '',
        value: p[cat.key],
        price: floors[i] + premiums[i][rank],
        points: STAT_AUCTION_RANK_POINTS[rank],
      })), rng),
    });
  }
  return draw;
}

// Only publish the current offers. Keep stats and points server-side until results.
export function publicStatAuctionRound(round) {
  return {
    stat: round.stat,
    label: round.label,
    unit: round.unit,
    lowerBetter: round.lowerBetter,
    cards: round.cards.map(({ team, name, image, role, country, price }, idx) => ({
      slot: idx,
      price,
      team,
      name,
      role,
      country,
      image,
    })),
  };
}

