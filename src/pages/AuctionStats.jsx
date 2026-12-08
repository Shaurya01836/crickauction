import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, ChevronRight, Gavel, Home, Users } from 'lucide-react';
import PageBackground from '../components/PageBackground';
import useDocumentTitle from '../hooks/useDocumentTitle';
import { fetchAuctionStats } from '../lib/directoryApi.js';
import { formatPurse, getPlayerAvatar } from '../lib/auctionDisplay.js';
import { auctionPlayerById } from '../lib/auctionRules.js';

const modeNames = {
  mega: 'IPL Mega', mega2025: 'IPL Mega 2025', mini: 'IPL Mini', vintage: 'IPL Vintage',
  hundred: 'The Hundred', sprint5: 'Fab 5', sprint11: 'Playing 11', legends: 'Legends',
};
const number = new Intl.NumberFormat('en-IN');
const fieldStyle = 'rounded-lg border border-white/10 bg-[#0e1015] px-3 py-2 text-sm text-white';
const rankings = [
  { id: 'count', label: 'Most bought' },
  { id: 'average', label: 'Average price' },
  { id: 'highest', label: 'Highest price' },
];

function PlayerPortrait({ player, className }) {
  const profile = auctionPlayerById(player.id);
  const jersey = getPlayerAvatar(player.name, profile?.country);
  return <img src={profile?.image || jersey} alt="" className={className} decoding="async"
    onError={event => { if (event.currentTarget.src !== jersey) event.currentTarget.src = jersey; }} />;
}

export default function AuctionStats() {
  useDocumentTitle('Auction Stats');
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (_) {}
  }, []);
  const [snapshot, setSnapshot] = useState(null);
  const [status, setStatus] = useState('loading');
  const [selectedMode, setSelectedMode] = useState('');
  const [selectedFranchise, setSelectedFranchise] = useState('');
  const [rankBy, setRankBy] = useState('count');
  const [franchiseMenuOpen, setFranchiseMenuOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchAuctionStats(controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setSnapshot(result);
      setStatus('ready');
    }).catch(() => {
      if (!controller.signal.aborted) setStatus('error');
    });
    return () => controller.abort();
  }, []);

  const MODE_ORDER = ['mini', 'mega', 'mega2025', 'vintage', 'sprint11', 'sprint5', 'legends', 'hundred'];
  const modes = [...(snapshot?.data?.modes || [])].sort(
    (a, b) => (MODE_ORDER.indexOf(a.id) === -1 ? 99 : MODE_ORDER.indexOf(a.id)) - (MODE_ORDER.indexOf(b.id) === -1 ? 99 : MODE_ORDER.indexOf(b.id))
  );
  const mode = modes.find(item => item.id === selectedMode) || modes.find(item => item.id === 'mini') || modes[0];
  const franchise = mode?.franchises.find(item => item.id === selectedFranchise);
  const players = [...(franchise ? franchise.players : mode?.players || [])]
    .sort((a, b) => b[rankBy] - a[rankBy] || b.count - a.count);
  const totals = snapshot?.data?.totals;

  return (
    <div className="relative min-h-screen bg-transparent text-white">
      <PageBackground showArt={false} />
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div className="absolute -top-24 left-1/4 h-96 w-96 rounded-full bg-white/[0.02] blur-[120px]" />
        <div className="absolute bottom-0 right-1/4 h-96 w-96 rounded-full bg-slate-500/[0.02] blur-[120px]" />
      </div>
      <header className="sticky top-0 z-50 flex h-14 items-center border-b border-white/10 bg-black/70 px-4 backdrop-blur-md sm:px-6 lg:px-8">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-medium tracking-wide">
          <Link to="/" className="flex min-h-11 items-center gap-1.5 text-gray-400 transition-colors hover:text-white">
            <Home size={14} aria-hidden="true" />
            Home
          </Link>
          <ChevronRight size={14} className="text-gray-600" aria-hidden="true" />
          <span aria-current="page">Auction Stats</span>
        </nav>
      </header>
      <main className="relative z-10 mx-auto max-w-6xl space-y-4 px-3 py-5 sm:space-y-6 sm:px-6 sm:py-8">
        <div className="relative overflow-hidden rounded-[1.75rem] border border-white/10 bg-[#0c0d10] p-4 shadow-[0_24px_60px_-15px_rgba(0,0,0,0.85)] sm:rounded-[2.2rem] sm:p-7">
          <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-white/[0.025] blur-3xl" />
          <h1 className="relative font-pixel text-[clamp(1.15rem,3.1vw,1.95rem)] uppercase tracking-tight text-white drop-shadow-[0_2px_12px_rgba(255,255,255,0.08)]">Auction Stats</h1>
          <p className="mt-2 text-sm text-slate-400">Human managers in completed cloud auctions started in the last 7 days.</p>
          {snapshot?.updatedAt && (
            <p className="mt-1 text-xs text-slate-400">
              Last data change <time dateTime={new Date(snapshot.updatedAt).toISOString()}>{new Date(snapshot.updatedAt).toLocaleString()}</time>
            </p>
          )}
        </div>

        {status === 'loading' && (
          <div role="status" aria-label="Loading auction stats" className="space-y-4 sm:space-y-6 animate-pulse">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-24 rounded-2xl border border-white/10 bg-[#0c0d10]" />
              ))}
            </div>
            <div className="rounded-[1.75rem] border border-white/10 bg-[#0c0d10] p-4 sm:rounded-[2.2rem] sm:p-7 space-y-4">
              <div className="h-9 w-64 rounded-xl bg-white/[0.05]" />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="h-24 rounded-2xl border border-white/10 bg-white/[0.03]" />
                ))}
              </div>
            </div>
          </div>
        )}
        {status === 'error' && <p role="alert">Auction stats are unavailable right now. Please try again later.</p>}
        {status === 'ready' && !totals?.auctions && <p>No auction stats are available for this window yet.</p>}
        {totals?.auctions > 0 && (
          <>
            <dl className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
              {[
                ['Auctions', totals.auctions, BarChart3], ['Managers', totals.managers, Users], ['Players bought', totals.purchases, Gavel],
              ].map(([label, value, Icon]) => (
                <div key={label} className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#0c0d10] p-4 sm:p-5">
                  <div>
                    <dt className="font-pixel text-[9px] uppercase tracking-wider text-slate-400">{label}</dt>
                    <dd className="mt-1.5 text-2xl font-black tabular-nums text-white">{number.format(value)}</dd>
                  </div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-300">
                    <Icon size={18} aria-hidden="true" />
                  </div>
                </div>
              ))}
            </dl>
            {mode && (
              <section className="space-y-4 rounded-[1.75rem] border border-white/10 bg-[#0c0d10] p-4 shadow-[0_24px_60px_-15px_rgba(0,0,0,0.85)] sm:rounded-[2.2rem] sm:p-7">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
                    {modes.map((item) => {
                      const active = item.id === mode.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => { setSelectedMode(item.id); setSelectedFranchise(''); }}
                          className={`shrink-0 rounded-xl px-3 py-1.5 font-pixel text-[9px] uppercase tracking-wider transition-all cursor-pointer touch-manipulation active:scale-[0.98] ${
                            active
                              ? 'bg-white text-black shadow-[0_4px_14px_rgba(255,255,255,0.12)]'
                              : 'border border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          {modeNames[item.id] || item.id}
                        </button>
                      );
                    })}
                  </div>
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() => setFranchiseMenuOpen((o) => !o)}
                      className={`${fieldStyle} flex min-w-[170px] items-center justify-between gap-2 cursor-pointer touch-manipulation`}
                    >
                      <span className="truncate">
                        {selectedFranchise ? `${selectedFranchise} · ${number.format(franchise?.picks || 0)} picks` : 'All franchises'}
                      </span>
                      <ChevronRight size={14} className={`text-slate-400 transition-transform ${franchiseMenuOpen ? 'rotate-90' : ''}`} />
                    </button>
                    {franchiseMenuOpen && (
                      <div className="absolute right-0 z-30 mt-1.5 max-h-60 w-56 overflow-y-auto rounded-xl border border-white/15 bg-[#0e1015] p-1 shadow-2xl">
                        <button
                          type="button"
                          onClick={() => { setSelectedFranchise(''); setFranchiseMenuOpen(false); }}
                          className={`w-full rounded-lg px-3 py-2 text-left text-xs transition-colors cursor-pointer ${!selectedFranchise ? 'bg-white text-black font-bold' : 'text-slate-300 hover:bg-white/10'}`}
                        >
                          All franchises
                        </button>
                        {mode.franchises.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => { setSelectedFranchise(item.id); setFranchiseMenuOpen(false); }}
                            className={`w-full rounded-lg px-3 py-2 text-left text-xs transition-colors cursor-pointer ${selectedFranchise === item.id ? 'bg-white text-black font-bold' : 'text-slate-300 hover:bg-white/10'}`}
                          >
                            {item.id} · {number.format(item.picks)} picks
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <p className="text-sm text-slate-300">
                  {formatPurse(mode.spend, mode.id)} spent on buys in this mode · {formatPurse(mode.averageSpend, mode.id)} per squad
                </p>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
                  <h2 className="font-pixel text-sm uppercase tracking-wider">Top 10 Most Bought</h2>
                  <div role="group" aria-label="Sort the top ten players" className="flex flex-wrap gap-1 rounded-xl border border-white/10 bg-white/[0.04] p-1">
                    {rankings.map(({ id, label }) => (
                      <button key={id} type="button" aria-pressed={rankBy === id} onClick={() => setRankBy(id)} className="min-h-9 rounded-lg px-2.5 text-[10px] font-bold text-slate-300 transition-colors hover:text-white aria-pressed:bg-white aria-pressed:text-black cursor-pointer touch-manipulation">
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                {players.length === 0 ? <p className="text-sm text-slate-400">No recorded purchases for this selection.</p> : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:gap-4">
                    {players.map((player, index) => (
                      <div
                        key={player.id}
                        className="relative flex items-center gap-3 lg:gap-4 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] p-3 lg:p-4"
                      >
                        <div
                          aria-hidden="true"
                          className="absolute bottom-0 left-0 h-0.5 bg-white/30"
                          style={{ width: `${(player[rankBy] / players[0][rankBy]) * 100}%` }}
                        />
                        <div className="relative h-16 w-16 lg:h-20 lg:w-20 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-black/50">
                          <PlayerPortrait player={player} className="h-full w-full object-cover object-top" />
                          <span className="absolute left-1 top-1 rounded bg-black/75 px-1.5 py-0.5 text-[9px] font-black tabular-nums text-white">
                            #{index + 1}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="truncate text-sm lg:text-base font-bold text-white">{player.name}</h3>
                          <dl className="mt-2 lg:mt-2.5 grid grid-cols-3 gap-1.5 lg:gap-2 text-[11px] lg:text-xs tabular-nums">
                            <div className="rounded-lg border border-white/[0.06] bg-white/[0.03] px-2 py-1.5">
                              <dt className="text-[9px] uppercase tracking-wider text-slate-400">Buys</dt>
                              <dd className="font-bold text-white">{number.format(player.count)}</dd>
                            </div>
                            <div className="rounded-lg border border-white/[0.06] bg-white/[0.03] px-2 py-1.5">
                              <dt className="text-[9px] uppercase tracking-wider text-slate-400">Avg</dt>
                              <dd className="font-bold text-slate-200">{formatPurse(player.average, mode.id)}</dd>
                            </div>
                            <div className="rounded-lg border border-white/[0.06] bg-white/[0.03] px-2 py-1.5">
                              <dt className="text-[9px] uppercase tracking-wider text-slate-400">High</dt>
                              <dd className="font-bold text-slate-200">{formatPurse(player.highest, mode.id)}</dd>
                            </div>
                          </dl>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
