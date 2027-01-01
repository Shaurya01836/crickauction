import { shuffleWithRng } from '../../shared/utils/seededRandom.js';
import { isPopularPlayer } from '../../higher-or-lower/engine/statCategories.js';

const FRANCHISES = ['CSK', 'MI', 'RCB', 'KKR', 'SRH', 'RR', 'DC', 'PBKS', 'GT', 'LSG'];

export function getOddOneOutPool(players) {
  return players.filter(
    (p) => isPopularPlayer(p) && Array.isArray(p.teams) && p.teams.length > 0
  );
}

export function createOddOneOutQuestion(players, recentOddIds = [], rng = Math.random, round = 0) {
  const pool = getOddOneOutPool(players);
  if (pool.length < 4) return null;

  const minM = round < 5 ? 90 : round < 12 ? 50 : 0;
  const teams = shuffleWithRng(FRANCHISES, rng);
  for (const team of teams) {
    const allInsiders = pool.filter((p) => p.teams.includes(team));
    const allOutsiders = pool.filter((p) => !p.teams.includes(team));
    if (allInsiders.length < 3 || allOutsiders.length < 1) continue;

    const tierInsiders = minM ? allInsiders.filter((p) => (p.m || 0) >= minM) : allInsiders;
    const insiders = tierInsiders.length >= 3 ? tierInsiders : allInsiders;
    const tierOutsiders = minM ? allOutsiders.filter((p) => (p.m || 0) >= minM) : allOutsiders;
    const outsidersAll = tierOutsiders.length ? tierOutsiders : allOutsiders;

    const freshOutsiders = outsidersAll.filter((p) => !recentOddIds.includes(p.id));
    const outsiderPool = freshOutsiders.length ? freshOutsiders : outsidersAll;
    const oddPlayer = outsiderPool[Math.floor(rng() * outsiderPool.length)];
    const pickedInsiders = shuffleWithRng(insiders, rng).slice(0, 3);
    const options = shuffleWithRng([...pickedInsiders, oddPlayer], rng);

    return {
      team,
      options,
      oddPlayerId: oddPlayer.id,
    };
  }
  return null;
}

