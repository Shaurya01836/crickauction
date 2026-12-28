import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Copy, Swords, Trophy, Users } from 'lucide-react';
import PageBackground from '../../../../components/PageBackground.jsx';
import useDocumentTitle from '../../../../hooks/useDocumentTitle.js';
import { useAuth } from '../../../../contexts/AuthContext.jsx';
import { leagueRequest } from '../../../../lib/directoryApi.js';
import MiniGameHeader from '../components/MiniGameHeader.jsx';
import RankedRun from '../components/RankedRun.jsx';

const games = [
  ['odd-one-out', 'Odd One Out', 'Find the outsider in 10 seconds.'],
  ['higher-or-lower', 'Higher or Lower', 'Mixed stats · 10 seconds per pick.'],
  ['career-path', 'Career Path', 'Three guesses per player. No timer.'],
];
const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-white/5 px-4 text-sm font-semibold hover:bg-white/10 disabled:opacity-50';
const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-300 px-5 text-sm font-bold text-black hover:bg-emerald-200 disabled:opacity-50';
const input = 'min-w-0 flex-1 rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-base focus:border-emerald-300';
const panel = 'rounded-3xl border border-white/10 bg-[#0c0d10] p-4 sm:p-6';

export default function Leaderboards() {
  useDocumentTitle('Mini-game leaderboards & friends | CrickAuction');
  const { user, loading } = useAuth();
  const [params] = useSearchParams();
  const friends = params.get('tab') === 'friends';
  const game = games.find(([id]) => id === params.get('game')) || games[0];
  const uid = user && !user.isAnonymous ? user.uid : '';
  return <div className="relative min-h-screen text-white">
    <PageBackground showArt={false} />
    <MiniGameHeader title={friends ? 'Friends' : 'Leaderboards'} />
    <main className="relative mx-auto max-w-3xl space-y-5 px-4 py-6 sm:py-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-pixel text-3xl sm:text-4xl">{friends ? 'Friends & rivalries' : 'Leaderboards'}</h1>
        <Link className={button} to={friends ? '?game=' + game[0] : '?tab=friends&game=' + game[0]}>
          {friends ? <><Trophy size={16} /> Rankings</> : <><Users size={16} /> Friends</>}
        </Link>
      </div>
      {!friends && <nav aria-label="Ranked games" className="grid grid-cols-3 rounded-2xl border border-white/10 bg-white/[0.03] p-1">
        {games.map(([id, name]) => <Link key={id} to={'?game=' + id} aria-current={game[0] === id ? 'page' : undefined}
          className={`grid min-h-12 place-items-center rounded-xl px-1 text-center text-xs font-bold sm:text-sm ${game[0] === id ? 'bg-white/10 text-emerald-200' : 'text-slate-400 hover:text-white'}`}>{name}</Link>)}
      </nav>}
      {loading ? <p role="status">Loading…</p> : <League key={uid} uid={uid} game={game} friends={friends} />}
    </main>
  </div>;
}

function League({ uid, game, friends }) {
  const [params, setParams] = useSearchParams();
  const { loginWithGoogle } = useAuth();
  const [me, setMe] = useState(null);
  const [busy, setBusy] = useState(Boolean(uid));
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [id, name, rules] = game;
  useEffect(() => {
    if (!uid) return;
    const controller = new AbortController();
    leagueRequest('me', null, controller.signal).then(result => {
      if (!controller.signal.aborted) setMe(result && { ...result, checked: new Date().toLocaleTimeString() });
    }).catch(e => { if (!controller.signal.aborted) setError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [uid, refresh]);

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

  if (params.has('play') && me && !friends) return <RankedRun key={id} game={id} title={name} savedTurn={me.active?.[id]}
    exit={() => setParams({ game: id }, { replace: true })}
    onRun={run => setMe(prev => ({ ...prev, scores: { ...prev.scores, [id]: run.best },
      active: { ...prev.active, [id]: run.question ? run.turn : null } }))} />;
  return <>
    {error && <p role="alert" className="text-sm text-amber-200">{error} {uid && <button className="underline" onClick={reload}>Refresh</button>}</p>}
    {!me && <section className={panel}>
      <h2 className="font-bold">{friends ? 'Play with people you know' : 'Put your streak on the board'}</h2>
      <p className="my-3 text-sm text-slate-400">Ranked scores and your chosen name are public. Solo runs stay on your device.</p>
      {!uid ? <button className={primary} disabled={busy} onClick={() => submit()}>Sign in with Google</button>
        : busy ? <p role="status">Loading…</p> : <form className="flex flex-wrap gap-2" onSubmit={e => {
          e.preventDefault();
          submit('join', { name: e.currentTarget.elements.alias.value });
        }}>
          <input required minLength={2} maxLength={24} className={input} name="alias" placeholder="Public nickname" aria-label="Public nickname" />
          <button className={primary}>Create profile</button>
        </form>}
    </section>}
    {friends ? me && <Friends me={me} busy={busy} submit={submit} reload={reload} refresh={refresh} /> : <>
      {me && <section className={panel + ' grid items-center gap-4 sm:grid-cols-[1fr_auto]'}>
        <div className="flex min-w-0 items-center gap-4">
          <strong className="text-4xl tracking-tight text-emerald-200 tabular-nums sm:text-5xl">{me.scores[id] || 0}</strong>
          <div className="min-w-0 border-l border-white/10 pl-4">
            <p className="truncate text-sm font-semibold">Best streak · {me.name}</p>
            <p className="mt-1 text-xs text-slate-400 sm:text-sm">{rules}</p>
          </div>
        </div>
        <button className={primary} disabled={busy} onClick={() => setParams({ game: id, play: '1' }, { replace: true })}><Swords size={17} /> Play ranked</button>
      </section>}
      <Board key={id} game={id} me={me} reload={uid ? reload : null} busy={busy} />
      <Link className="block text-center text-sm text-slate-300 underline" to={'/mini-games/' + id}>Practice {name} solo</Link>
    </>}
  </>;
}

function Board({ game, me, reload, busy }) {
  const [rows, setRows] = useState(null);
  const [friendsOnly, setFriendsOnly] = useState(false);
  const [checked, setChecked] = useState('');
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    leagueRequest('top?game=' + game, null, controller.signal).then(data => {
      if (controller.signal.aborted) return;
      setRows(data);
      setChecked(new Date().toLocaleTimeString());
    })
      .catch(() => { if (!controller.signal.aborted) setRows(false); });
    return () => controller.abort();
  }, [game, refresh]);
  const list = friendsOnly && me ? [{ ...me, name: me.name + ' (you)' }, ...me.friends.filter(f => f.accepted)]
    .map(p => ({ name: p.name, best: p.scores[game] })).filter(r => r.best).sort((a, b) => b.best - a.best) : rows;
  return <section className={panel}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 font-bold"><Trophy size={18} className="text-amber-300" /> {friendsOnly ? 'Friends' : 'Global top 50'}</h2>
      {me && <button className={button} onClick={() => setFriendsOnly(!friendsOnly)}>{friendsOnly ? 'Show global' : 'Friends only'}</button>}
    </div>
    <div className="my-2 flex items-center justify-between gap-3 text-xs text-slate-400">
      <p>All-time best streak · Ties share a rank
        {friendsOnly ? <span className="mt-1 block">Last checked {me?.checked}</span>
          : checked && <span className="mt-1 block">Last checked {checked} · Cached for up to 1 min</span>}
      </p>
      <button className={button} disabled={busy || (!friendsOnly && rows === null)} onClick={() => {
        reload?.();
        if (friendsOnly) return;
        setRows(null);
        setRefresh(n => n + 1);
      }}>Refresh</button>
    </div>
    {!list?.length ? <p className="py-8 text-center text-sm text-slate-400" role="status">{list === null ? 'Loading…' : list === false ? 'Rankings unavailable. Try again later.' : 'No ranked streaks yet. Be the first!'}</p> :
      <ol className="divide-y divide-white/[0.07]">{list.map(({ name, best }, i) => {
        const rank = list.findIndex(r => r.best === best) + 1;
        return <li key={i} className="flex items-center gap-3 py-3 tabular-nums">
          <span className={`w-8 text-center font-bold ${rank <= 3 ? 'text-amber-200' : 'text-slate-500'}`}>{rank}</span>
          <span className="min-w-0 flex-1 truncate font-semibold">{name}</span>
          <strong className="text-lg text-emerald-200">{best}</strong>
        </li>;
      })}</ol>}
  </section>;
}

function Friends({ me, busy, submit, reload, refresh }) {
  const [copied, setCopied] = useState('');
  const [code, setCode] = useState('');
  return <>
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><p className="text-sm text-slate-400">Your friend code · {me.name}</p>
          <strong className="select-all font-mono text-xl tracking-widest text-emerald-200">{me.code}</strong></div>
        <button className={button} onClick={async () => {
          try { await navigator.clipboard.writeText(me.code); setCopied('Copied'); }
          catch { setCopied('Select the code to copy'); }
        }}><Copy size={16} /> {copied || 'Copy code'}</button>
      </div>
      <form className="mt-5 flex flex-wrap gap-2" onSubmit={async e => {
        e.preventDefault();
        if (await submit('friends', { action: 'request', code: code.trim().toUpperCase() })) setCode('');
      }}>
        <input className={input} aria-label="Friend code" required placeholder="Enter a friend’s code" value={code} onChange={e => setCode(e.target.value)} />
        <button className={primary} disabled={busy}>Send request</button>
      </form>
    </section>
    <section className={panel}>
      <div className="flex items-center justify-between gap-2"><h2 className="font-bold">Friends &amp; requests · {me.friends.length}/50</h2>
        <button className={button} disabled={busy} onClick={reload}>Refresh</button></div>
      {!me.friends.length && <p className="mt-5 text-sm text-slate-400">Share your code to compare streaks and see who finished higher in shared cloud auctions.</p>}
      {me.friends.map(f => <Friend key={f.code + refresh} friend={f} me={me} busy={busy} submit={submit} />)}
    </section>
  </>;
}

function Friend({ friend: f, me, busy, submit }) {
  const [result, setResult] = useState(null);
  const [open, setOpen] = useState(false);
  const act = action => submit('friends', { action, code: f.code });
  async function compare() {
    setOpen(!open);
    if (open || result?.wins != null) return;
    try { setResult(await leagueRequest('rivalry?code=' + f.code)); }
    catch { setResult({ error: 'Could not load shared finishes.' }); }
  }
  return <div className="mt-4 border-t border-white/10 pt-4">
    <div className="flex flex-wrap items-center gap-2">
      <div className="min-w-0 flex-1"><p className="truncate font-semibold">{f.name}</p>
        <p className="text-xs text-slate-400">{f.accepted ? 'Friend' : f.incoming ? 'Wants to connect' : 'Request sent'}</p></div>
      {f.accepted ? <button className={button} aria-expanded={open} onClick={compare}>Compare</button>
        : f.incoming ? <button className={primary} disabled={busy} onClick={() => act('accept')}>Accept</button> : null}
      <button disabled={busy} className="min-h-11 text-xs text-slate-400 hover:text-red-300" onClick={() => {
        if (!f.accepted || window.confirm('Remove ' + f.name + ' from friends?')) act('remove');
      }}>{f.accepted ? 'Remove' : f.incoming ? 'Decline' : 'Cancel'}</button>
    </div>
    {open && !!f.accepted && <div className="mt-3 space-y-3 rounded-2xl bg-white/[0.04] p-4 text-sm">
      <div className="grid grid-cols-[1fr_3rem_3rem] gap-2 text-right text-xs text-slate-400"><span className="text-left">Best streaks</span><span>You</span><span>Them</span></div>
      {games.map(([id, name]) => <div key={id} className="grid grid-cols-[1fr_3rem_3rem] gap-2 text-right">
        <Link to={'?game=' + id} className="text-left hover:underline">{name}</Link><b>{me.scores[id] || '–'}</b><b>{f.scores[id] || '–'}</b>
      </div>)}
      <p className="border-t border-white/10 pt-3 font-semibold text-emerald-200">{!result ? 'Loading finishes…' : result.error ||
        (result.wins + result.losses ? `Higher finish · You ${result.wins} – ${result.losses} Them` : 'No shared finishes found')}</p>
      <p className="text-xs text-slate-400">Up to 10 completed auctions in both players’ last 100 cloud history entries.</p>
    </div>}
  </div>;
}
