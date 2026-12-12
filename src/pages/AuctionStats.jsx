import { useEffect, useState } from 'react';
import './AuctionStats.css';
import { Link } from 'react-router-dom';
import { BarChart3, ChevronDown, ChevronRight, Layers, Shield, Gavel, Home, Users } from 'lucide-react';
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
const rankings = [
  { id: 'count', label: 'Most bought' },
  { id: 'average', label: 'Average price' },
  { id: 'highest', label: 'Highest price' },
];

function StatsFilter({ label, icon: Icon, value, onChange, children }) {
  return (
    <label className="relative min-w-0">
      <span className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-400">
        <Icon size={14} aria-hidden="true" />{label}
      </span>
      <select className="stats-filter" value={value} onChange={event => onChange(event.target.value)}>
        {children}
      </select>
      <ChevronDown size={15} aria-hidden="true" className="pointer-events-none absolute bottom-3.5 right-2 text-slate-400" />
    </label>
  );
}

function PlayerPortrait({ player, className }) {
  const profile = auctionPlayerById(player.id);
  const jersey = getPlayerAvatar(player.name, profile?.country);
  return <img src={profile?.image || jersey} alt="" className={className} decoding="async"
    onError={event => { if (event.currentTarget.src !== jersey) event.currentTarget.src = jersey; }} />;
}

export default function AuctionStats() {
  useDocumentTitle();
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (_) {}
  }, []);
  const [snapshot, setSnapshot] = useState(null);
  const [status, setStatus] = useState('loading');
  const [selectedMode, setSelectedMode] = useState('');
  const [selectedFranchise, setSelectedFranchise] = useState('');
  const [rankBy, setRankBy] = useState('count');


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
      <main className="relative z-10 mx-auto max-w-5xl space-y-5 px-3 py-6 sm:space-y-7 sm:px-6 sm:py-10">
        <div className="flex flex-wrap items-end justify-between gap-2 px-1">
          <div>
            <h1 className="font-pixel text-2xl uppercase tracking-tight sm:text-4xl">Auction Stats</h1>
            <p className="mt-2 text-sm text-slate-400">Fan purchases in cloud auctions over the last 7 days.</p>
          </div>
          {snapshot?.updatedAt && (
            <p className="text-xs text-slate-400">
              Updated <time dateTime={new Date(snapshot.updatedAt).toISOString()}>
                {new Date(snapshot.updatedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
              </time>
            </p>
          )}
        </div>
        {status === 'loading' && (
          <div role="status" aria-label="Loading auction stats" className="space-y-4 sm:space-y-6 animate-pulse">
            <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-24 rounded-2xl border border-white/10 bg-[#0c0d10]" />
              ))}
            </div>
            <div className="rounded-[1.75rem] border border-white/10 bg-[#0c0d10] p-4 sm:rounded-[2.2rem] sm:p-7 space-y-4">
              <div className="h-9 w-full max-w-64 rounded-xl bg-white/[0.05]" />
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
            <dl className="grid grid-cols-3 divide-x divide-white/10 rounded-2xl border border-white/10 bg-[#0c0d10] py-4 sm:py-5">
              {[
                ['Auctions', totals.auctions, BarChart3, 'text-emerald-300'],
                ['Managers', totals.managers, Users, 'text-violet-300'],
                ['Purchases', totals.purchases, Gavel, 'text-amber-300'],
              ].map(([label, value, Icon, color]) => (
                <div key={label} className="px-1 text-center sm:px-6 sm:text-left">
                  <dt className="flex items-center justify-center gap-2 text-xs font-medium text-slate-400 sm:justify-start sm:text-sm">
                    <Icon size={16} className={`hidden sm:block ${color}`} aria-hidden="true" />
                    {label}
                  </dt>
                  <dd className="mt-1 text-[clamp(0.875rem,4.4vw,1.875rem)] font-bold tabular-nums tracking-tight">{number.format(value)}</dd>
                </div>
              ))}
            </dl>
            {mode && (
              <section className="rounded-3xl border border-white/10 bg-[#0c0d10] p-3 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <h2 className="font-pixel text-lg tracking-tight sm:text-xl">Player rankings</h2>
                  <div className="grid grid-cols-2 gap-2 sm:w-[24rem] sm:gap-3">
                    <StatsFilter label="Auction mode" icon={Layers} value={mode.id}
                      onChange={id => { setSelectedMode(id); setSelectedFranchise(''); }}>
                      {modes.map(item => <option key={item.id} value={item.id}>{modeNames[item.id] || item.id}</option>)}
                    </StatsFilter>
                    <StatsFilter label="Franchise" icon={Shield} value={selectedFranchise} onChange={setSelectedFranchise}>
                      <option value="">All franchises</option>
                      {mode.franchises.map(item => (
                        <option key={item.id} value={item.id}>{item.id} &middot; {number.format(item.picks)} picks</option>
                      ))}
                    </StatsFilter>
                  </div>
                </div>
                <p className="my-4 text-xs leading-relaxed text-slate-400 sm:text-sm">
                  {modeNames[mode.id] || mode.id} · <strong className="text-slate-200">{formatPurse(mode.spend, mode.id)}</strong> spent across all franchises · {formatPurse(mode.averageSpend, mode.id)} per squad
                </p>
                <div role="group" aria-label="Rank players by" className="mb-3 grid grid-cols-3 rounded-xl bg-black/50 p-1 sm:inline-grid">
                  {rankings.map(({ id, label }) => (
                    <button key={id} type="button" aria-pressed={rankBy === id} onClick={() => setRankBy(id)}
                      className="min-h-10 cursor-pointer rounded-lg text-[11px] font-semibold text-slate-400 transition-colors hover:text-white aria-pressed:bg-emerald-300/15 aria-pressed:text-emerald-200 sm:px-4 sm:text-xs">
                      {label}
                    </button>
                  ))}
                </div>
                {players.length === 0 ? <p className="py-6 text-sm text-slate-400">No recorded purchases for this selection.</p> : (
                  <ol className="divide-y divide-white/10 border-y border-white/10">
                    {players.map((player, index) => (
                      <li key={player.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 py-3 sm:grid-cols-[auto_minmax(0,1fr)_minmax(15rem,45%)]">
                        <div className="row-span-2 flex items-center gap-2 sm:row-span-1">
                          <span className={`w-4 text-center text-xs tabular-nums ${index === 0 ? 'font-bold text-lime-200' : 'text-slate-400'}`}>{index + 1}</span>
                          <PlayerPortrait player={player} className="h-12 w-12 rounded-lg bg-white/5 object-cover object-top" />
                        </div>
                        <h3 className="min-w-0 break-words text-sm font-semibold sm:text-base">{player.name}</h3>
                        <dl className="col-start-2 grid grid-cols-3 gap-2 sm:col-start-3">
                          {[
                            ['count', 'Buys', number.format(player.count)],
                            ['average', 'Avg. price', formatPurse(player.average, mode.id)],
                            ['highest', 'Top price', formatPurse(player.highest, mode.id)],
                          ].map(([id, label, value]) => (
                            <div key={id} className="flex min-w-0 flex-col-reverse gap-0.5">
                              <dt className="text-[10px] leading-tight text-slate-400">{label}</dt>
                              <dd className={rankBy === id ? 'break-words text-xs font-bold leading-tight tabular-nums text-lime-200 sm:text-sm' : 'break-words text-xs font-medium leading-tight tabular-nums text-slate-300 sm:text-sm'}>{value}</dd>
                            </div>
                          ))}
                        </dl>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
