import { createSeededRng } from '../../shared/utils/seededRandom.js';
import { roleHint } from '../../shared/utils/roleHint.js';
import { isPopularPlayer } from '../../higher-or-lower/engine/statCategories.js';

export const CAREER_PATH_MAX_TRIES = 3;

export function getCareerPathPool(players) {
  return players.filter(
    (p) => isPopularPlayer(p) && (p.m || 0) >= 25 && Array.isArray(p.teams) && p.teams.length >= 2 && Boolean(p.country)
  );
}

export function pickCareerPathTarget(pool, recentIds = [], seed, round = 0) {
  if (!pool.length) return null;
  const rng = createSeededRng(seed);
  const fresh = pool.filter((p) => !recentIds.includes(p.id));
  const base = fresh.length ? fresh : pool;
  const minM = round < 5 ? 100 : round < 12 ? 50 : 0;
  const tiered = minM ? base.filter((p) => (p.m || 0) >= minM) : base;
  const candidates = tiered.length ? tiered : base;
  return candidates[Math.floor(rng() * candidates.length)];
}

/**
 * Masks the leading letter of every word and reveals only isolated interior/trailing
 * letters so players cannot type a prefix or 2-letter substring into search.
 */
export function smartMaskPlayerName(name) {
  return String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      const len = word.length;
      if (len <= 2) return '_'.repeat(len);
      const reveal = new Set(len >= 6 ? [2, len - 1] : [Math.floor(len / 2)]);
      return [...word].map((ch, idx) => (reveal.has(idx) ? ch : '_')).join('');
    })
    .join(' ');
}

export function buildCareerClues(player) {
  if (!player) return [];
  const eraText = Array.isArray(player.yrs) && player.yrs.length === 2
    ? `${player.yrs[0]} – ${player.yrs[1]} · ${player.m} Matches`
    : `${player.m} IPL Matches`;

  return [
    { label: 'Role & Country', value: `${roleHint(player)} · ${player.country}` },
    { label: 'IPL Era', value: eraText },
    { label: 'Name Hint', value: smartMaskPlayerName(player.name) },
  ];
}
