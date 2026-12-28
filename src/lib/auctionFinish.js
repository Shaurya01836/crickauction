import { ALL_PLAYERS } from './auctionRules.js';
import { computeSquadDepartmentBalance, resolveSquadPlayer } from './auctionDisplay.js';

export function getPointsForRank(rank) {
  if (rank === 1) return 25;
  if (rank === 2) return 18;
  if (rank === 3) return 15;
  if (rank === 4) return 12;
  return 5;
}

/**
 * Ranks all teams in a completed auction and returns the target team's finish.
 * Uses AI Scout scores when available, otherwise deterministic squad department balance.
 */
export function computeAuctionFinish(teams = [], targetTeamId, aiAnalysis = null) {
  if (!Array.isArray(teams) || teams.length === 0 || !targetTeamId) {
    return null;
  }

  const aiScoreMap = new Map();
  if (Array.isArray(aiAnalysis?.teams)) {
    for (const entry of aiAnalysis.teams) {
      if (entry?.teamId && typeof entry.score === 'number') {
        aiScoreMap.set(entry.teamId, entry.score);
      }
    }
  }
  const aiWinnerId = aiAnalysis?.winner?.teamId || null;

  const scored = teams.map((t) => {
    const teamId = t.teamId || t.team_id;
    const rawSquad = Array.isArray(t.squad) ? t.squad : [];
    const resolved = rawSquad.map((entry) => resolveSquadPlayer(entry, ALL_PLAYERS)).filter(Boolean);
    const deterministic = computeSquadDepartmentBalance(resolved).balancedRating;
    const aiScore = aiScoreMap.get(teamId);
    const rating = typeof aiScore === 'number' ? aiScore : deterministic;
    const isAiWinner = Boolean(aiWinnerId && teamId === aiWinnerId);
    return { teamId, rating, playerCount: resolved.length, isAiWinner };
  });

  scored.sort((a, b) => {
    if (a.isAiWinner !== b.isAiWinner) return a.isAiWinner ? -1 : 1;
    if (b.rating !== a.rating) return b.rating - a.rating;
    return b.playerCount - a.playerCount;
  });

  const idx = scored.findIndex((s) => s.teamId === targetTeamId);
  if (idx === -1) return null;

  const rank = idx + 1;
  const rating = Number(scored[idx].rating.toFixed(1));
  return {
    rank,
    totalTeams: scored.length,
    is1st: rank === 1,
    isTop3: rank <= 3,
    isTop4: rank <= 4,
    rating,
    leaguePoints: getPointsForRank(rank),
  };
}
