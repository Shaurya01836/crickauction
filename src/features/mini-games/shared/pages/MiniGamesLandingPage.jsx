import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../../../contexts/AuthContext.jsx';
import { ArrowRight, Swords, Trophy, X } from 'lucide-react';
import { readLastRoom, clearLastRoom } from '../../../../lib/lastRoom.js';
import { leagueRequest } from '../../../../lib/directoryApi.js';
import GameCardLink from '../components/GameCardLink.jsx';
import PageBackground from '../../../../components/PageBackground.jsx';
import useDocumentTitle from '../../../../hooks/useDocumentTitle.js';
import MiniGameHeader from '../components/MiniGameHeader.jsx';
import LeagueAvatar from '../components/LeagueAvatar.jsx';
import { CareerPathStage, CricketGridStage, HigherOrLowerStage, StatAuctionStage, StatLadderStage, OddOneOutStage, RankingStage, RouletteStage, StatDuelStage } from '../components/MiniGameArt.jsx';
import { readStorageJson } from '../utils/storage.js';

const GAMES = [
  {
    id: 'stat-ladder', title: 'Stat Ladder', preview: <StatLadderStage />, multi: true,
    description: 'Chase one big IPL goal like 16,500 runs or 475 wickets across 5 picks.',
    bestLabel: 'Picks', best: () => 5,
  },
  {
    id: 'stat-auction', title: 'Stat Auction', preview: <StatAuctionStage />, multi: true,
    description: 'Buy five players with ₹40 Cr. Pick the best stat each round.',
    bestLabel: 'Rounds', best: () => 5,
  },
  {
    id: 'stat-duel', title: 'Stat Duel', preview: <StatDuelStage />, multi: true, ranked: true,
    description: 'Over or Under on IPL stats. Play endless ranked streaks or 7-round 1v1 duels.',
    bestLabel: 'Best streak', best: () => readStorageJson('stat-duel-guest-best', 0),
  },
  {
    id: 'franchise-roulette', title: 'Franchise Roulette', preview: <RouletteStage />, multi: true,
    description: 'Spin for a franchise and draft one player. Build your strongest XI in 11 spins.',
    bestLabel: 'Spins', best: () => 11,
  },
  {
    id: 'blind-ranking', title: 'Blind Ranking', preview: <RankingStage />, multi: true,
    description: 'Rank five IPL players with 20 seconds per pick. Run out of time and a random open spot locks in.',
    bestLabel: 'Players', best: () => 5,
  },
  {
    id: 'higher-or-lower',
    title: 'Higher or Lower',
    preview: <HigherOrLowerStage />,
    description: 'Compare two players’ IPL stats. Make your pick in 10 seconds to keep your streak going.',
    ranked: true, bestLabel: 'Best streak',
    best: () => readStorageJson('ca_mg_higher_lower_v1', {})?.stats?.bestStreak || 0,
  },
  {
    id: 'odd-one-out',
    title: 'Odd One Out',
    preview: <OddOneOutStage />,
    description: '4 players, 1 franchise. Spot the cricketer who never played for that team.',
    ranked: true, bestLabel: 'Best streak',
    best: () => readStorageJson('ca_mg_odd_one_out_v1', {})?.stats?.bestStreak || 0,
  },
  {
    id: 'career-path',
    title: 'Career Path',
    preview: <CareerPathStage />,
    description: 'Identify the cricketer from their IPL franchise journey and progressive career clues.',
    ranked: true, bestLabel: 'Best streak',
    best: () => readStorageJson('ca_mg_career_path_v1', {})?.stats?.bestStreak || 0,
  },
  {
    id: 'cricket-grid',
    title: 'Cricket Grid',
    preview: <CricketGridStage />,
    description: 'Match a player to each pair of clues. You have 9 guesses to fill the grid.',
    bestLabel: 'Best score',
    best: () => `${readStorageJson('ca_mg_cricket_grid_v1', {})?.stats?.bestScore || 0}/9`,
  },
];

export default function MiniGamesLandingPage() {
  useDocumentTitle();
  const { user } = useAuth();
  const [lastBattle, setLastBattle] = useState(() => readLastRoom('battle'));
  const [invites, setInvites] = useState([]);
  const [filter, setFilter] = useState('all');
  const signedInUid = user && !user.isAnonymous ? user.uid : '';
  const gameTitles = Object.fromEntries(GAMES.map(g => [g.id, g.title]));
  const visibleGames = filter === 'ranked' ? GAMES.filter(g => g.ranked)
    : filter === '1v1' ? GAMES.filter(g => g.multi)
    : GAMES;
  const FILTERS = [
    ['all', 'All', GAMES.length],
    ['ranked', 'Ranked', GAMES.filter(g => g.ranked).length],
    ['1v1', '1v1', GAMES.filter(g => g.multi).length],
  ];

  useEffect(() => {
    if (!signedInUid) return;
    let controller;
    let lastChecked = 0;
    const loadInvites = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastChecked < 30_000) return;
      lastChecked = Date.now();
      controller?.abort();
      controller = new AbortController();
      leagueRequest('invites', null, controller.signal)
        .then(list => { if (!controller.signal.aborted && Array.isArray(list)) setInvites(list); })
        .catch(() => { /* silent — never block mini-games hub */ });
    };
    loadInvites();
    document.addEventListener('visibilitychange', loadInvites);
    return () => {
      document.removeEventListener('visibilitychange', loadInvites);
      controller?.abort();
    };
  }, [signedInUid]);

  async function dismissInvite(id) {
    setInvites(prev => prev.filter(inv => inv.id !== id));
    try { await leagueRequest('invite', { action: 'dismiss', id }); } catch { /* ignore */ }
  }

  return (
    <div className="relative min-h-screen text-white">
      <PageBackground showArt={false} />
      <MiniGameHeader />
      {invites.length > 0 && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-x-3 top-3 z-[100] mx-auto max-w-md space-y-2 sm:left-auto sm:right-4 sm:top-4 sm:mx-0 sm:w-96"
        >
          {invites.map(inv => (
            <div key={inv.id} className="flex items-center gap-3 rounded-2xl border border-emerald-300/40 bg-[#0c0d10]/95 px-3.5 py-2.5 text-sm shadow-2xl shadow-black/60 backdrop-blur-md">
              <LeagueAvatar name={inv.fromName} photo={inv.fromPhoto} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-white">{inv.fromName} challenged you</p>
                <p className="text-xs text-emerald-200">{gameTitles[inv.game] || inv.game} · 1v1</p>
              </div>
              <Link to={`/mini-games/${inv.game}?battle=${inv.roomCode}`} onClick={() => dismissInvite(inv.id)} className="shrink-0 rounded-lg bg-emerald-200 px-3 py-1.5 text-xs font-bold text-black hover:bg-emerald-100">
                Join
              </Link>
              <button
                type="button"
                aria-label="Dismiss challenge"
                onClick={() => dismissInvite(inv.id)}
                className="shrink-0 rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
          ))}
        </div>
      )}
      <main className="relative z-10 mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-12 lg:py-16">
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
        <header>
          <h1 className="font-pixel text-3xl uppercase tracking-tight sm:text-5xl">Mini Games</h1>
          <p className="mt-1.5 text-sm text-slate-400 sm:text-base">Play solo or challenge friends 1v1 across {GAMES.length} IPL games.</p>
        </header>
        <div className="mt-5 flex flex-col gap-3 border-b border-white/10 pb-4 sm:flex-row sm:items-center sm:justify-between md:mt-7">
          <div aria-label="Filter mini games" className="grid grid-cols-3 rounded-xl border border-white/10 bg-white/[.03] p-1 sm:inline-flex sm:w-auto">
            {FILTERS.map(([key, label, count]) => {
              const active = filter === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(key)}
                  className={`inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors sm:px-4 ${
                    active
                      ? key === 'ranked'
                        ? 'bg-amber-300/15 text-amber-200 ring-1 ring-inset ring-amber-300/30'
                        : 'bg-emerald-200/15 text-emerald-200 ring-1 ring-inset ring-emerald-200/30'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {label} <span className="tabular-nums opacity-70">{count}</span>
                </button>
              );
            })}
          </div>
          <nav aria-label="Mini game rankings" className="grid grid-cols-2 gap-2 text-sm font-semibold sm:flex sm:shrink-0">
            <Link
              to="/mini-games/leaderboards"
              className="flex h-10 items-center justify-center gap-2 rounded-xl border border-amber-300/20 bg-amber-300/10 px-4 text-amber-200 transition-colors hover:bg-amber-300/20"
            >
              <Trophy size={15} aria-hidden="true" /> Leaderboards
            </Link>
            <Link
              to="/mini-games/friends"
              className="flex h-10 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
            >
              <Swords size={15} aria-hidden="true" /> Friends
            </Link>
          </nav>
        </div>
        <div className="mt-5 grid gap-5 md:mt-6 md:grid-cols-2 lg:grid-cols-3 md:gap-6">
          {visibleGames.map(game => (
            <GameCardLink
              key={game.id}
              gameTitle={game.title}
              ranked={game.ranked}
              to={`/mini-games/${game.id}`}
              className="group flex flex-col overflow-hidden rounded-3xl border border-white/10 bg-[#0c0d10] shadow-xl transition-colors hover:border-white/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-200"
            >
              {game.preview}
              <div className="flex flex-1 flex-col p-5 sm:p-6">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-pixel text-xl tracking-tight">{game.title}</h2>
                  {(game.ranked || game.multi) && (
                    <div className="flex shrink-0 items-center gap-1.5">
                      {game.ranked && <span className="rounded-md border border-amber-300/30 bg-amber-300/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-200">Ranked</span>}
                      {game.multi && <span className="rounded-md border border-emerald-200/30 bg-emerald-200/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-200">1v1</span>}
                    </div>
                  )}
                </div>
                <p className="mb-5 mt-2 text-sm leading-relaxed text-slate-300">{game.description}</p>
                <div className="mt-auto flex items-center justify-between gap-2 border-t border-white/10 pt-4">
                  <span className="flex items-center gap-2 text-xs text-slate-400">
                    {(game.ranked || !game.multi) && <Trophy size={16} className={game.ranked ? 'text-amber-300' : 'text-emerald-200'} aria-hidden="true" />}
                    {game.bestLabel}
                    <strong className="text-base tabular-nums text-white">{game.ranked && user && !user.isAnonymous
                      ? readStorageJson('league-best:' + user.uid + ':' + game.id, '–') : game.best()}</strong>
                  </span>
                  <span className="flex min-h-11 items-center gap-3 rounded-xl bg-emerald-200 px-5 text-sm font-bold text-black group-hover:bg-emerald-100">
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
