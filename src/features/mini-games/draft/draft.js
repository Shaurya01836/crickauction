import { IPL_PLAYERS } from '../../../data/players.js';
import { officialMiniProfiles, appendedMiniProfiles } from '../../../data/miniAuctionPlayers.js';
import { getOfficialRetentions } from '../../../data/retentions.js';
import { TEAMS } from '../../../data/teams.js';
import { isOverseasPlayer } from '../../../lib/auctionDisplay.js';
import { shuffleWithRng } from '../shared/utils/seededRandom.js';

const roster = IPL_PLAYERS.filter(p => TEAMS.some(team => team.id === p.team));

// Post-auction assignments apply only to Franchise Roulette.
const purchases = {
  MI: [
    'Matheesha Pathirana', 'Jhathavedh Subramanyan', 'Rahul Kumar',
    'Divyansh Joshi', 'Krish Bhagat', 'SDNV Prasad',
    'Kartik Yadav', 'Navpreet Singh',
  ],
  CSK: [
    'Samant Jakhar', 'Avesh Khan', 'Tushar Deshpande',
    'Nathan Smith', 'Nitish Rana', 'Prashant Veer',
    'Daksh Kamra',
  ],
  RCB: [
    'Tom Curran', 'Shahrukh Khan', 'Manvanth Kumar',
    'Pratyush Kumar', 'Badal Rawat',
  ],
  KKR: [
    'Ben Stokes', 'Dan Lawrence', 'Nehal Wadhera',
    'Rahul Tripathi', 'Shamar Joseph', 'Onkar Tarmale',
    'Yudhvir Singh', 'Sairaj Patil',
  ],
  SRH: [
    'Bailapudi Yeswanth', 'Shai Hope', 'Ravi Singh',
    'Abishek Porel', 'Shimron Hetmyer', 'Rachin Ravindra',
    'Abhilash Shetty',
  ],
  RR: [
    'Nahid Rana', 'James Coles', 'Vikalp Tiwari',
    'Pukhraj Mann', 'Kodimela Himateja', 'JJ Basson',
  ],
  DC: [
    'Sonny Baker', 'Paul Walter', 'Mahli Beardman',
    'Jaydev Unadkat', 'Sukhdeep Singh Bajwa', 'Ashwin Hebbar',
    'Aryaman Singh', 'Sahil Parakh', 'Vivek Shelar',
  ],
  PBKS: [
    'Trent Boult', 'Akash Deep', 'Richard Gleeson',
    'Nikhil Chaudhary', 'Tejasvi Dahiya', 'Kartik Chadha',
    'Aman Khan',
  ],
  LSG: [
    'Siddharth Joon', 'Uday Saharan', 'Deepak Chahar',
    'Spencer Johnson', 'Dushmantha Chameera', 'Raj Limbani',
    'Rohan Rana', 'Emanjot Singh Chahal',
  ],
  GT: [
    'Anrich Nortje', 'Md Kounain Quraishi', 'Yash Rathod',
  ],
};

const miniProfiles = new Map([...officialMiniProfiles, ...appendedMiniProfiles].map(p => [p.name, p]));
export const rouletteRoster = TEAMS.flatMap(({ id }) => {
  const retained = getOfficialRetentions(id).players;
  return [
    ...roster.filter(p => retained.some(entry => entry.id === p.id)),
    ...purchases[id].map(name => ({ ...miniProfiles.get(name), team: id })),
  ];
});

// We don't track popularity. Include both established IPL regulars and highly rated newcomers.
const regulars = roster.filter(p => p.rating >= 80 || p.stats?.matches >= 80);
const surprises = roster.filter(p => !regulars.includes(p));

export function drawRanking(random = Math.random, values) {
  const surprise = random() < 0.4;
  // Scored matches need five distinct values so each rank has exactly one answer.
  const used = new Set();
  const eligible = p => !values || (values.has(p.id) && !used.has(values.get(p.id)));
  const draw = [];
  for (const player of shuffleWithRng(regulars, random)) {
    if (!eligible(player)) continue;
    draw.push(player);
    if (values) used.add(values.get(player.id));
    if (surprise && draw.length === 4) {
      const pool = surprises.filter(eligible);
      if (pool.length) draw.push(pool[Math.floor(random() * pool.length)]);
    }
    if (draw.length === 5) break;
  }
  if (draw.length !== 5) throw new Error('Not enough players with distinct ranking values.');
  return shuffleWithRng(draw, random);
}

export function randomOpenRank(slots) {
  const open = slots.flatMap((p, i) => p ? [] : [i]);
  return open[Math.floor(Math.random() * open.length)];
}

export function drawFranchises() {
  return [...shuffleWithRng(TEAMS, Math.random), TEAMS[Math.floor(Math.random() * TEAMS.length)]];
}

export function availablePlayers(team, picks) {
  const full = picks.filter(p => isOverseasPlayer(p)).length >= 4;
  return rouletteRoster.filter(p => p.team === team.id && !picks.some(pick => pick.id === p.id)
    && !(full && isOverseasPlayer(p)));
}

export function startRankingTimer(page, tick) {
  let remaining = 20000;
  let deadline;
  let timer;
  function update() {
    const ms = deadline - performance.now();
    tick(Math.max(0, Math.ceil(ms / 1000)));
    if (ms > 0) timer = setTimeout(update, ms % 1000 || 1000);
  }
  function visibility() {
    clearTimeout(timer);
    if (page.hidden) {
      if (deadline !== undefined) remaining = Math.max(0, deadline - performance.now());
    } else {
      deadline = performance.now() + remaining;
      timer = setTimeout(update, remaining % 1000 || Math.min(remaining, 1000));
    }
  }
  visibility();
  page.addEventListener('visibilitychange', visibility);
  return () => {
    clearTimeout(timer);
    page.removeEventListener('visibilitychange', visibility);
  };
}
