import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Swords, Trophy, X } from 'lucide-react';
import { readLastRoom, clearLastRoom } from '../../../../lib/lastRoom.js';
import GameCardLink from '../components/GameCardLink.jsx';
import PageBackground from '../../../../components/PageBackground.jsx';
import useDocumentTitle from '../../../../hooks/useDocumentTitle.js';
import MiniGameHeader from '../components/MiniGameHeader.jsx';
import { CareerPathStage, CricketGridStage, HigherOrLowerStage, StatAuctionStage, OddOneOutStage, RankingStage, RouletteStage, StatDuelStage } from '../components/MiniGameArt.jsx';
import { readStorageJson } from '../utils/storage.js';

const GAMES = [
  {
    id: 'stat-auction', title: 'Stat Auction', preview: <StatAuctionStage />,
    description: 'Buy five players with ₹40 Cr. Pick the best stat each round, solo or 1v1.',
    accent: '#818cf8', bestLabel: 'Rounds', best: () => 5,
  },
  {
    id: 'stat-duel', title: 'Stat Duel', preview: <StatDuelStage />,
    description: 'Over or Under on IPL player stats across 7 timed rounds. No elimination. Solo or 1v1.',
    accent: '#6ee7b7', bestLabel: 'Rounds', best: () => 7,
  },
  {
    id: 'franchise-roulette', title: 'Franchise Roulette', preview: <RouletteStage />,
    description: 'Spin for a franchise and draft one player. Build your strongest XI in 11 spins.',
    accent: '#67e8f9', bestLabel: 'Spins', best: () => 11,
  },
  {
    id: 'blind-ranking', title: 'Blind Ranking', preview: <RankingStage />,
    description: 'Rank five IPL players with 20 seconds per pick. Run out of time and a random open spot locks in.',
    accent: '#fcd34d', bestLabel: 'Players', best: () => 5,
  },
  {
    id: 'higher-or-lower',
    title: 'Higher or Lower',
    preview: <HigherOrLowerStage />,
    description: 'Compare two players’ IPL stats. Make your pick in 10 seconds to keep your streak going.',
    accent: '#c5adff',
    bestLabel: 'Best streak',
    best: () => readStorageJson('ca_mg_higher_lower_v1', {})?.stats?.bestStreak || 0,
  },
  {
    id: 'odd-one-out',
    title: 'Odd One Out',
    preview: <OddOneOutStage />,
    description: '4 players, 1 franchise. Spot the cricketer who never played for that team.',
    accent: '#fb7185',
    bestLabel: 'Best streak',
    best: () => readStorageJson('ca_mg_odd_one_out_v1', {})?.stats?.bestStreak || 0,
  },
  {
    id: 'career-path',
    title: 'Career Path',
    preview: <CareerPathStage />,
    description: 'Identify the cricketer from their IPL franchise journey and progressive career clues.',
    accent: '#38bdf8',
    bestLabel: 'Best streak',
    best: () => readStorageJson('ca_mg_career_path_v1', {})?.stats?.bestStreak || 0,
  },
  {
    id: 'cricket-grid',
    title: 'Cricket Grid',
    preview: <CricketGridStage />,
    description: 'Match a player to each pair of clues. You have 9 guesses to fill the grid.',
    accent: '#87f5cf',
    bestLabel: 'Best score',
    best: () => `${readStorageJson('ca_mg_cricket_grid_v1', {})?.stats?.bestScore || 0}/9`,
  },
];

export default function MiniGamesLandingPage() {
  useDocumentTitle();
  const [lastBattle, setLastBattle] = useState(() => readLastRoom('battle'));

  return (
    <div className="relative min-h-screen text-white">
      <PageBackground showArt={false} />
      <MiniGameHeader />
      <main className="relative z-10 mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-12 lg:py-16">
        {lastBattle && (
          <div className="mb-5 flex items-center gap-3 rounded-2xl border border-emerald-200/30 bg-emerald-200/10 px-4 py-3 text-sm">
            <Swords size={18} className="shrink-0 text-emerald-200" aria-hidden="true" />
            <Link to={lastBattle.path} className="min-w-0 flex-1 font-medium text-white hover:underline">
              Rejoin <span className="text-emerald-200">{lastBattle.title} 1v1</span> · {lastBattle.code}
            </Link>
            <Link to={lastBattle.path} className="shrink-0 rounded-lg bg-emerald-200 px-3 py-1.5 text-xs font-bold text-black hover:bg-emerald-100">
              Rejoin
            </Link>
            <button
              type="button"
              aria-label="Dismiss rejoin banner"
              onClick={() => { clearLastRoom(lastBattle.code); setLastBattle(null); }}
              className="shrink-0 rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        )}
        <h1 className="font-pixel text-3xl uppercase tracking-tight sm:text-5xl">Mini Games</h1>
        <p className="mt-2 text-sm text-slate-400 sm:text-base">Play all six games solo or challenge a friend in Franchise Roulette and Blind Ranking.</p>
        <div className="mt-6 grid gap-5 md:mt-9 md:grid-cols-2 md:gap-6">
          {GAMES.map(game => (
            <GameCardLink
              key={game.id}
              gameTitle={game.title}
              to={`/mini-games/${game.id}`}
              style={{ '--accent': game.accent }}
              className="group flex flex-col overflow-hidden rounded-3xl border border-white/10 bg-[#0c0d10] shadow-xl transition-colors hover:border-[var(--accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
            >
              {game.preview}
              <div className="flex flex-1 flex-col p-5 sm:p-6">
                <h2 className="font-pixel text-xl tracking-tight lg:text-2xl">{game.title}</h2>
                <p className="mb-5 mt-2 text-sm leading-relaxed text-slate-300">{game.description}</p>
                <div className="mt-auto flex items-center justify-between gap-2 border-t border-white/10 pt-4">
                  <span className="flex items-center gap-2 text-xs text-slate-400">
                    <Trophy size={16} color={game.accent} aria-hidden="true" />
                    {game.bestLabel}
                    <strong className="text-base tabular-nums text-white">{game.best()}</strong>
                  </span>
                  <span className="flex min-h-11 items-center gap-3 rounded-xl bg-[var(--accent)] px-5 text-sm font-bold text-black group-hover:brightness-110">
                    Play <ArrowRight size={17} className="motion-safe:transition-transform motion-safe:group-hover:translate-x-1" aria-hidden="true" />
                  </span>
                </div>
              </div>
            </GameCardLink>
          ))}
        </div>
      </main>
    </div>
  );
}
