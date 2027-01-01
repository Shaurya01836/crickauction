import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { Check, ChevronDown, Trophy } from 'lucide-react';
import PageBackground from '../../../../components/PageBackground.jsx';
import useDocumentTitle from '../../../../hooks/useDocumentTitle.js';
import { leagueRequest } from '../../../../lib/directoryApi.js';
import MiniGameHeader from '../components/MiniGameHeader.jsx';
import LeagueAvatar from '../components/LeagueAvatar.jsx';

const games = [
  ['odd-one-out', 'Odd One Out'],
  ['higher-or-lower', 'Higher or Lower'],
  ['career-path', 'Career Path'],
  ['stat-duel', 'Stat Duel'],
];
const panel = 'rounded-3xl border border-white/10 bg-[#0c0d10] p-4 sm:p-6';

// Client-side cache matching the Worker's 60s leaderboard Cache-Control.
const CACHE_TTL_MS = 60_000;
const topCache = new Map();

function readCachedTop(game) {
  const entry = topCache.get(game);
  if (!entry || Date.now() - entry.at > CACHE_TTL_MS) return null;
  return entry.rows;
}

function BoardSkeleton() {
  return (
    <div role="status" aria-label="Loading leaderboard" className="animate-pulse space-y-4">
      <div className="grid grid-cols-3 items-end gap-2 sm:gap-3">
        {[0, 1, 2].map(i => (
          <div key={i} className={`flex flex-col items-center rounded-2xl border border-white/[.07] bg-white/[.02] px-2 ${i === 1 ? 'py-5' : 'py-3.5'}`}>
            <div className="mb-2 h-4 w-8 rounded-full bg-white/10" />
            <div className={`rounded-full bg-white/10 ${i === 1 ? 'size-12' : 'size-9'}`} />
            <div className="mt-2.5 h-3 w-16 rounded bg-white/10" />
            <div className="mt-2 h-5 w-10 rounded bg-white/10" />
          </div>
        ))}
      </div>
      <div className="divide-y divide-white/[.07]">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 py-2.5">
            <div className="h-3 w-6 rounded bg-white/10" />
            <div className="size-9 rounded-full bg-white/10" />
            <div className="h-3.5 flex-1 rounded bg-white/10" />
            <div className="h-4 w-8 rounded bg-white/10" />
          </div>
        ))}
      </div>
    </div>
  );
}

function PodiumCard({ rank, name, photo, best }) {
  const accent = {
    1: { top: 'border-t-amber-300', badge: 'bg-amber-300 text-black', score: 'text-amber-200', pad: 'sm:py-5' },
    2: { top: 'border-t-slate-300', badge: 'bg-slate-300 text-black', score: 'text-slate-100', pad: '' },
    3: { top: 'border-t-orange-300', badge: 'bg-orange-300 text-black', score: 'text-orange-200', pad: '' },
  }[rank];
  return (
    <div className={`flex flex-col items-center rounded-2xl border border-white/10 border-t-2 bg-white/[.02] px-2 py-3.5 text-center ${accent.top} ${accent.pad}`}>
      <span className={`mb-2 rounded-full px-2 py-0.5 text-[10px] font-black tabular-nums ${accent.badge}`}>#{rank}</span>
      <LeagueAvatar name={name} photo={photo} size={rank === 1 ? 'lg' : 'md'} />
      <p className="mt-2 w-full truncate text-xs font-bold text-white sm:text-sm" title={name}>{name}</p>
      <strong className={`mt-1 font-pixel text-lg tabular-nums sm:text-xl ${accent.score}`}>{best}</strong>
    </div>
  );
}

function GameDropdown({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const current = games.find(([id]) => id === value) || games[0];

  useEffect(() => {
    if (!open) return undefined;
    const onDown = e => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const onKey = e => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        className="inline-flex min-h-11 w-[168px] cursor-pointer items-center justify-between gap-2 whitespace-nowrap rounded-xl border border-white/10 bg-[#0c0d10] px-3.5 text-sm font-bold text-emerald-200 transition-colors hover:border-white/20 focus:border-emerald-300/60 focus:outline-none sm:w-[188px] sm:px-4"
      >
        <span className="truncate">{current[1]}</span>
        <ChevronDown size={15} aria-hidden="true" className={`shrink-0 text-slate-400 transition-transform duration-150 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ul
          role="listbox"
          aria-label="Select ranked game"
          className="absolute right-0 z-30 mt-2 w-52 overflow-hidden rounded-2xl border border-white/10 bg-[#121318] p-1.5 shadow-2xl"
        >
          {games.map(([id, name]) => {
            const active = id === current[0];
            return (
              <li key={id} role="option" aria-selected={active}>
                <button
                  type="button"
                  onClick={() => { onChange(id); setOpen(false); }}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                    active ? 'bg-emerald-200/12 text-emerald-200' : 'text-slate-300 hover:bg-white/[.06] hover:text-white'
                  }`}
                >
                  <span>{name}</span>
                  {active && <Check size={15} aria-hidden="true" className="shrink-0" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function Leaderboards() {
  useDocumentTitle('Mini-game leaderboards | CrickAuction');
  const [params, setParams] = useSearchParams();
  if (params.get('tab') === 'friends') return <Navigate to="/mini-games/friends" replace />;
  const game = games.find(([id]) => id === params.get('game')) || games[0];

  return (
    <div className="relative min-h-screen text-white">
      <PageBackground showArt={false} />
      <MiniGameHeader title="Leaderboards" />
      <main className="relative mx-auto max-w-3xl space-y-4 px-4 py-6 sm:space-y-5 sm:py-10">
        <div className="flex items-center justify-between gap-2 sm:gap-3">
          <h1 className="min-w-0 truncate font-pixel text-2xl sm:text-4xl">Leaderboards</h1>
          <GameDropdown value={game[0]} onChange={id => setParams({ game: id })} />
        </div>
        <Board key={game[0]} game={game[0]} />
      </main>
    </div>
  );
}

function Board({ game }) {
  const [rows, setRows] = useState(() => readCachedTop(game));
  useEffect(() => {
    if (readCachedTop(game)) return undefined;
    const controller = new AbortController();
    leagueRequest('top?game=' + game, null, controller.signal)
      .then(data => {
        if (controller.signal.aborted) return;
        topCache.set(game, { rows: data, at: Date.now() });
        setRows(data);
      })
      .catch(() => { if (!controller.signal.aborted) setRows(false); });
    return () => controller.abort();
  }, [game]);

  const top3 = Array.isArray(rows) && rows.length >= 3 ? rows.slice(0, 3) : null;
  const rest = top3 ? rows.slice(3) : rows;

  return <section className={panel}>
    <div className="mb-4 flex items-center gap-2">
      <Trophy size={16} className="text-amber-300" />
      <h2 className="text-sm font-bold sm:text-base">Top 20</h2>
    </div>

    {rows === null ? <BoardSkeleton /> : rows === false ? (
      <p className="py-10 text-center text-sm text-slate-400" role="status">Rankings unavailable. Try again later.</p>
    ) : !rows.length ? (
      <p className="py-10 text-center text-sm text-slate-400" role="status">No ranked streaks yet. Be the first!</p>
    ) : (
      <>
        {top3 && (
          <div className="mb-4 grid grid-cols-3 items-end gap-2 sm:gap-3">
            <PodiumCard rank={2} name={top3[1].name} photo={top3[1].photo} best={top3[1].best} />
            <PodiumCard rank={1} name={top3[0].name} photo={top3[0].photo} best={top3[0].best} />
            <PodiumCard rank={3} name={top3[2].name} photo={top3[2].photo} best={top3[2].best} />
          </div>
        )}
        <ol className="divide-y divide-white/[.07]">
          {rest.map(({ name, photo, best }, i) => {
            const rank = rows.findIndex(r => r.best === best) + 1;
            return <li key={i} className="flex items-center gap-3 py-2.5 tabular-nums">
              <span className={`w-6 shrink-0 text-center text-xs font-bold ${rank <= 3 ? 'text-amber-200' : 'text-slate-500'}`}>{rank}</span>
              <LeagueAvatar name={name} photo={photo} />
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{name}</span>
              <strong className="text-base text-emerald-200">{best}</strong>
            </li>;
          })}
        </ol>
      </>
    )}
  </section>;
}
