import { rouletteRoster } from './draft.js';
import { rouletteProfiles } from './rouletteProfiles.js';
import { roleHint } from '../shared/utils/roleHint.js';

const roster = new Map(rouletteRoster.map(p => [p.id,p]));
const sum = values => values.reduce((total,n) => total+n,0);
const has = (p, pattern) => p.traits?.some(t => pattern.test(t));

function roleFit(player, position) {
  if (player.role === 'Bowler') return position >= 8 ? 100 : position === 7 ? 70 : position === 6 ? 30 : 0;
  if (has(player,/Opener/)) return position <= 3 ? 100 : position <= 5 ? 65 : position <= 7 ? 25 : 0;
  if (has(player,/Finisher/)) return position >= 5 && position <= 7 ? 100 : position <= 8 ? 70 : position <= 9 ? 30 : 10;
  if (player.role === 'All-Rounder') return position >= 4 && position <= 8 ? 95 : position === 3 || position === 9 ? 70 : 40;
  return position <= 6 ? 95 : position === 7 ? 70 : position === 8 ? 35 : 0;
}

function positionFit(player, position) {
  const counts = rouletteProfiles[player.id]?.positions;
  const innings = counts ? sum(counts) : 0;
  const fallback = roleFit(player,position);
  if (!innings) return fallback;

  // Openers are interchangeable. The last three spots are a shared tail.
  const opening = counts[0]+counts[1];
  const tail = counts[8]+counts[9]+counts[10];
  const frequency = [opening,opening,...counts.slice(2,8),tail,tail,tail];
  const peak = Math.max(...frequency);
  let distance = Infinity;
  frequency.forEach((count,i) => {
    if (count >= Math.min(peak, innings * 0.2)) distance = Math.min(distance,Math.abs(i+1-position));
  });
  const baseFit = [100, 85, 20, 10, 0][distance] ?? 0;
  // Soften the neighbor halo when a player barely batted at this exact slot (< 5% of innings).
  const fit = distance === 1 && frequency[position - 1] < innings * 0.05 ? 55 : baseFit;
  const weight = Math.min(1,innings/10);
  let scored = fallback + (fit-fallback)*weight;
  const h = rouletteProfiles[player.id];
  const isBowlerOpt = bowlingOption(player);
  if (position >= 8 && !isBowlerOpt) scored = Math.min(scored, 25);
  if (player.role === 'Bowler' && position <= 5) scored = Math.min(scored, 15);
  // Let frontline bowlers and bowling all-rounders (2+ overs/game) slot in as bowlers at #7-#11.
  if (position >= 7 && isBowlerOpt && (player.role === 'Bowler' || h?.balls >= 12 * h?.games)) {
    return Math.max(scored, position >= 8 ? 95 : 85);
  }
  return scored;
}

function bowlingOption(p) {
  if (p.role === 'Bowler') return true;
  if (p.role !== 'All-Rounder') return false;
  const history = rouletteProfiles[p.id];
  if (history?.games >= 5) return history.balls >= 6*history.games;
  return has(p,/Pace All-Rounder|Spin All-Rounder|Spinner|Death Specialist/) || !p.traits?.length;
}

export function rateXI(lineup) {
  const players = lineup.map(p => roster.get(p?.id));
  if (players.length !== 11 || players.includes(undefined) || new Set(players).size !== 11) return null;
  const quality = sum(players.map(p => p.rating))/11;
  const position = sum(players.map((p,i) => positionFit(p,i+1)))/11;
  const options = players.filter(bowlingOption);
  const topBowlers = [...options].sort((a,b) => b.rating - a.rating).slice(0,5);
  const pace = options.some(p => roleHint(p) === 'Pacer' || has(p,/Pace All-Rounder|Express Pace|Death Specialist/));
  const spin = options.some(p => roleHint(p) === 'Spinner' || has(p,/Spin All-Rounder|Spinner/));
  const bowling = Math.round((sum(topBowlers.map(p => p.rating))/5)*0.8 + (pace ? 10 : 0) + (spin ? 10 : 0));
  const keeper = players.some(p => p.role === 'Wicket-Keeper');
  const depth = players.slice(0,7).filter(p => p.role !== 'Bowler').length;
  const finisher = players.slice(4,7).some(p => has(p,/Finisher/) || (rouletteProfiles[p.id]?.positions.slice(5,7).some(n => n >= 5)));
  const bowlersInTop5 = players.slice(0,5).filter(p => p.role === 'Bowler').length;
  const battersInTail = players.slice(7).filter(p => p.role === 'Batsman' || p.role === 'Wicket-Keeper').length;
  const balance = Math.max(0, (keeper ? 35 : 0) + depth*4 + (finisher ? 17 : 0) + (options.length >= 6 ? 10 : 0) + (pace && spin ? 10 : 0) - bowlersInTop5*20 - battersInTail*15);
  const raw = quality*0.4 + position*0.35 + bowling*0.15 + balance*0.1;
  const orderFactor = Math.min(1, 0.45 + 0.65*(position/100));
  const total = raw*orderFactor;
  return {total:Math.round(total*10)/10, quality:Math.round(quality), position:Math.round(position), bowling, balance};
}
