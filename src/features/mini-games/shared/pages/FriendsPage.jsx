import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, Swords, Trophy } from 'lucide-react';
import PageBackground from '../../../../components/PageBackground.jsx';
import useDocumentTitle from '../../../../hooks/useDocumentTitle.js';
import { useAuth } from '../../../../contexts/AuthContext.jsx';
import { leagueRequest } from '../../../../lib/directoryApi.js';
import MiniGameHeader from '../components/MiniGameHeader.jsx';
import LeagueAvatar from '../components/LeagueAvatar.jsx';
import { readStorageJson, writeStorageJson } from '../utils/storage.js';

const streakGames = [
  ['odd-one-out', 'Odd One Out'],
  ['higher-or-lower', 'Higher or Lower'],
  ['career-path', 'Career Path'],
];
const battleTitles = {
  'stat-ladder': 'Stat Ladder',
  'stat-auction': 'Stat Auction',
  'stat-duel': 'Stat Duel',
  'franchise-roulette': 'Franchise Roulette',
  'blind-ranking': 'Blind Ranking',
};
const button = 'inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-white/5 px-3.5 text-sm font-semibold hover:bg-white/10 disabled:opacity-50';
const primary = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-300 px-5 text-sm font-bold text-black hover:bg-emerald-200 disabled:opacity-50';
const input = 'min-w-0 flex-1 rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-base focus:border-emerald-300';
const panel = 'rounded-3xl border border-white/10 bg-[#0c0d10] p-4 sm:p-6';

function FriendsListSkeleton() {
  return (
    <div role="status" aria-label="Loading friends" className="mt-4 animate-pulse space-y-3.5">
      {[0, 1, 2].map(i => (
        <div key={i} className="flex items-center gap-3 border-t border-white/10 pt-3.5 first:border-t-0 first:pt-0">
          <div className="size-9 rounded-full bg-white/10" />
          <div className="flex-1 space-y-1.5">
            <div className="h-3.5 w-28 rounded bg-white/10" />
            <div className="h-2.5 w-16 rounded bg-white/10" />
          </div>
          <div className="h-9 w-20 rounded-xl bg-white/10" />
        </div>
      ))}
    </div>
  );
}

export default function FriendsPage() {
  useDocumentTitle('Friends & rivalries | CrickAuction');
  const { user, loading } = useAuth();
  const uid = user && !user.isAnonymous ? user.uid : '';

  return (
    <div className="relative min-h-screen text-white">
      <PageBackground showArt={false} />
      <MiniGameHeader title="Friends" />
      <main className="relative mx-auto max-w-3xl space-y-4 px-4 py-6 sm:space-y-5 sm:py-10">
        <h1 className="font-pixel text-3xl sm:text-4xl">Friends</h1>
        {loading ? (
          <section className={panel}>
            <FriendsListSkeleton />
          </section>
        ) : <FriendsContent key={uid} uid={uid} />}
      </main>
    </div>
  );
}

function FriendsContent({ uid }) {
  const { loginWithGoogle } = useAuth();
  const cacheKey = uid ? `league-code:${uid}` : '';
  const [cached, setCached] = useState(() => (cacheKey ? readStorageJson(cacheKey, null) : null));
  const [me, setMe] = useState(null);
  const [busy, setBusy] = useState(Boolean(uid));
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [copied, setCopied] = useState('');
  const [code, setCode] = useState('');

  useEffect(() => {
    if (!uid) return;
    const controller = new AbortController();
    leagueRequest('me', { action: 'friends' }, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        setMe(result);
        if (result?.code) {
          const info = { code: result.code, name: result.name };
          setCached(info);
          writeStorageJson(cacheKey, info);
        }
      })
      .catch(e => { if (!controller.signal.aborted) setError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [uid, refresh, cacheKey]);

  function reload() {
    setError('');
    setBusy(true);
    setRefresh(n => n + 1);
  }

  async function submit(path, data) {
    setBusy(true);
    setError('');
    try {
      if (!uid) await loginWithGoogle();
      else {
        await leagueRequest(path, data);
        reload();
        return true;
      }
    } catch (e) { setError(e.message); }
    setBusy(false);
  }

  if (!uid) {
    return (
      <section className={panel}>
        <h2 className="font-bold">Play with people you know</h2>
        <p className="my-2.5 text-sm text-slate-400">Sign in with Google to get your friend code, send 1v1 challenges, and compare auction finishes.</p>
        {error && <p role="alert" className="mb-3 text-sm text-amber-200">{error}</p>}
        <button className={primary} disabled={busy} onClick={() => submit()}>Sign in with Google</button>
      </section>
    );
  }

  const invites = me?.invites || [];
  const profile = me || cached;

  return <>
    {error && <p role="alert" className="rounded-xl border border-amber-300/30 bg-amber-300/10 px-3.5 py-2.5 text-sm text-amber-200">
      {error} <button className="ml-2 cursor-pointer font-semibold underline" onClick={reload}>Retry</button>
    </p>}
    {invites.length > 0 && (
      <section className="rounded-3xl border border-emerald-200/30 bg-emerald-200/[.06] p-4 sm:p-5 space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-bold text-emerald-200">
          <Swords size={16} /> Incoming 1v1 challenges
        </h2>
        {invites.map(inv => (
          <div key={inv.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-[#0c0d10] p-3">
            <LeagueAvatar name={inv.fromName} photo={inv.fromPhoto} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-white">{inv.fromName}</p>
              <p className="text-xs text-slate-400">{battleTitles[inv.game] || inv.game} · 1v1</p>
            </div>
            <Link
              to={`/mini-games/${inv.game}?battle=${inv.roomCode}`}
              className="inline-flex min-h-10 items-center rounded-xl bg-emerald-300 px-4 text-sm font-bold text-black hover:bg-emerald-200"
            >
              Join
            </Link>
            <button
              type="button"
              disabled={busy}
              onClick={() => submit('invite', { action: 'dismiss', id: inv.id })}
              className="min-h-10 cursor-pointer px-2 text-xs text-slate-400 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        ))}
      </section>
    )}
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs text-slate-400">Your friend code{profile?.name ? ` · ${profile.name}` : ''}</p>
          {profile?.code ? (
            <strong className="select-all font-mono text-xl tracking-widest text-emerald-200">{profile.code}</strong>
          ) : (
            <div className="mt-1 h-7 w-40 animate-pulse rounded bg-white/10" aria-label="Loading friend code" />
          )}
        </div>
        <button className={button} disabled={!profile?.code} onClick={async () => {
          try { await navigator.clipboard.writeText(profile.code); setCopied('Copied'); }
          catch { setCopied('Select the code to copy'); }
        }}><Copy size={15} /> {copied || 'Copy code'}</button>
      </div>
      <form className="mt-4 flex flex-wrap gap-2" onSubmit={async e => {
        e.preventDefault();
        if (await submit('friends', { action: 'request', code: code.trim().toUpperCase() })) setCode('');
      }}>
        <input className={input} aria-label="Friend code" required placeholder="Enter a friend’s code" value={code} onChange={e => setCode(e.target.value)} />
        <button className={primary} disabled={busy}>Send request</button>
      </form>
    </section>
    <section className={panel}>
      <h2 className="text-sm font-bold sm:text-base">Friends &amp; requests{me ? ` · ${me.friends.length}/50` : ''}</h2>
      {!me ? (busy ? <FriendsListSkeleton /> : null) : <>
        {!me.friends.length && <p className="mt-4 text-sm text-slate-400">Share your code to compare streaks and track shared cloud auctions.</p>}
        {me.friends.map(f => <Friend key={f.code + refresh} friend={f} me={me} busy={busy} submit={submit} />)}
      </>}
    </section>
  </>;
}

function Friend({ friend: f, me, busy, submit }) {
  const [result, setResult] = useState(null);
  const [compare, setCompare] = useState(false);
  const act = action => submit('friends', { action, code: f.code });

  async function toggleCompare() {
    if (compare) return setCompare(false);
    setCompare(true);
    if (result?.wins != null) return;
    try { setResult(await leagueRequest('rivalry?code=' + f.code)); }
    catch { setResult({ error: 'Could not load shared finishes.' }); }
  }

  const wins = result?.wins ?? 0;
  const losses = result?.losses ?? 0;
  const totalRivalry = wins + losses;

  return <div className="mt-3.5 border-t border-white/10 pt-3.5">
    <div className="flex flex-wrap items-center gap-2.5">
      <LeagueAvatar name={f.name} photo={f.photo} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{f.name}</p>
        <p className="text-xs text-slate-400">{f.accepted ? 'Friend' : f.incoming ? 'Wants to connect' : 'Request sent'}</p>
      </div>
      {f.accepted ? (
        <button type="button" className={button} aria-expanded={compare} onClick={toggleCompare}>
          Compare
        </button>
      ) : f.incoming ? (
        <button type="button" className={primary} disabled={busy} onClick={() => act('accept')}>Accept</button>
      ) : null}
      <button type="button" disabled={busy} className="min-h-10 cursor-pointer px-1 text-xs text-slate-400 hover:text-red-300" onClick={() => {
        if (!f.accepted || window.confirm('Remove ' + f.name + ' from friends?')) act('remove');
      }}>{f.accepted ? 'Remove' : f.incoming ? 'Decline' : 'Cancel'}</button>
    </div>

    {compare && !!f.accepted && (
      <div className="mt-3 space-y-4 rounded-2xl border border-white/10 bg-white/[.03] p-4">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 pb-3 border-b border-white/[.08]">
          <div className="flex min-w-0 items-center gap-2">
            <LeagueAvatar name={me.name} photo={me.photo} />
            <span className="truncate text-sm font-bold text-white">You</span>
          </div>
          <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">VS</span>
          <div className="flex min-w-0 items-center justify-end gap-2">
            <span className="truncate text-sm font-bold text-white">{f.name}</span>
            <LeagueAvatar name={f.name} photo={f.photo} />
          </div>
        </div>

        <div className="space-y-3">
          {streakGames.map(([id, name]) => {
            const mine = me.scores[id] || 0;
            const theirs = f.scores[id] || 0;
            const max = Math.max(mine, theirs, 1);
            return (
              <div key={id} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <strong className={`tabular-nums text-sm ${mine > theirs ? 'text-emerald-200' : 'text-slate-300'}`}>{mine || '–'}</strong>
                  <Link to={'/mini-games/leaderboards?game=' + id} className="font-semibold text-slate-400 hover:text-white">{name}</Link>
                  <strong className={`tabular-nums text-sm ${theirs > mine ? 'text-amber-200' : 'text-slate-300'}`}>{theirs || '–'}</strong>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <div className="flex h-1.5 justify-end overflow-hidden rounded-full bg-white/10">
                    <div className={`h-full rounded-full ${mine >= theirs ? 'bg-emerald-300' : 'bg-white/30'}`} style={{ width: `${(mine / max) * 100}%` }} />
                  </div>
                  <div className="flex h-1.5 justify-start overflow-hidden rounded-full bg-white/10">
                    <div className={`h-full rounded-full ${theirs >= mine ? 'bg-amber-300' : 'bg-white/30'}`} style={{ width: `${(theirs / max) * 100}%` }} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 rounded-xl border border-white/[.08] bg-[#0c0d10] px-3.5 py-2.5 text-xs">
          <span className="flex items-center gap-1.5 font-semibold text-slate-300">
            <Trophy size={14} className="text-amber-300" /> Shared auctions
          </span>
          <strong className="tabular-nums text-emerald-200">
            {!result ? 'Loading…' : result.error || (totalRivalry ? `You ${wins} – ${losses} Them` : 'None yet')}
          </strong>
        </div>
      </div>
    )}
  </div>;
}
