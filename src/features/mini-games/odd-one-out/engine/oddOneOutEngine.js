import { shuffleWithRng } from '../../shared/utils/seededRandom.js';
import { isPopularPlayer } from '../../higher-or-lower/engine/statCategories.js';

const FRANCHISES = ['CSK', 'MI', 'RCB', 'KKR', 'SRH', 'RR', 'DC', 'PBKS', 'GT', 'LSG'];

export function getOddOneOutPool(players) {
  return players.filter(
    (p) => isPopularPlayer(p) && Array.isArray(p.teams) && p.teams.length > 0
  );
}

export function createOddOneOutQuestion(players, recentOddIds = [], rng = Math.random) {
  const pool = getOddOneOutPool(players);
  if (pool.length < 4) return null;

  const teams = shuffleWithRng(FRANCHISES, rng);
  for (const team of teams) {
    const insiders = pool.filter((p) => p.teams.includes(team));
    const outsidersAll = pool.filter((p) => !p.teams.includes(team));
    if (insiders.length < 3 || outsidersAll.length < 1) continue;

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

