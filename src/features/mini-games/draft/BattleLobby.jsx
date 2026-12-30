import { Fragment, useEffect, useRef, useState } from 'react';
import { Copy, Share2, Swords, UserPlus } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useBattle } from './useBattle.js';
import { BattleResultContext } from '../shared/hooks/useResultEffects.js';
import { saveLastRoom, clearLastRoom } from '../../../lib/lastRoom.js';
import { useAuth } from '../../../contexts/AuthContext.jsx';
import { leagueRequest } from '../../../lib/directoryApi.js';
import LeagueAvatar from '../shared/components/LeagueAvatar.jsx';

const button = 'inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-200 px-4 text-sm font-bold text-black disabled:cursor-default disabled:opacity-50';

function PlayersSkeleton() {
  return (
    <div role="status" aria-label="Connecting to room" className="mb-4 animate-pulse space-y-2.5">
      {[0, 1].map(i => (
        <div key={i} className="flex items-center gap-2">
          <span className="size-2 rounded-full bg-white/15" />
          <span className="h-3.5 w-28 rounded bg-white/10" />
          <span className="ml-auto h-3 w-10 rounded bg-white/10" />
        </div>
      ))}
    </div>
  );
}

function FriendsPickerSkeleton() {
  return (
    <div role="status" aria-label="Loading friends" className="animate-pulse space-y-2">
      {[0, 1, 2].map(i => (
        <div key={i} className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[.02] px-3 py-2">
          <div className="size-9 rounded-full bg-white/10" />
          <div className="h-3.5 flex-1 rounded bg-white/10" />
          <div className="h-8 w-14 rounded-lg bg-white/10" />
        </div>
      ))}
    </div>
  );
}

export default function BattleLobby({game, code, uid, create, title, dialog = Fragment, children}) {
  const Dialog = dialog;
  const navigate = useNavigate();
  const { user } = useAuth();
  const {room, status, error, ended, send, retry} = useBattle(game, code, uid, create, !children);
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const [pickingFriends, setPickingFriends] = useState(false);
  const [friends, setFriends] = useState(null);
  const [friendsBusy, setFriendsBusy] = useState(false);
  const [friendsErr, setFriendsErr] = useState('');
  const [sending, setSending] = useState('');
  const [sent, setSent] = useState({});
  const playedMatch = useRef(null);
  const pickingRef = useRef(false);
  pickingRef.current = pickingFriends;
  function claimResult() {
    if (playedMatch.current === room.match) return false;
    playedMatch.current = room.match;
    return true;
  }
  const path = '/mini-games/' + game + '?battle=' + code;
  const link = window.location.origin + path;
  const started = room && room.phase !== 'waiting';
  const canInvite = Boolean(user && !user.isAnonymous && /^[A-F0-9]{10}$/.test(code));

  useEffect(() => {
    if (started && !children) navigate(path);
  }, [started, children, navigate, path]);

  useEffect(() => {
    if (room && room.phase !== 'done' && !ended) saveLastRoom({ kind: 'battle', code, title, path });
    else if (room?.phase === 'done' || ended) clearLastRoom(code);
  }, [room?.phase, ended, code, title, path]);

  useEffect(() => {
    if (!room || room.phase === 'done') return;
    if (!window.history.state?.inBattle) window.history.pushState({ inBattle: true }, '');
    const handlePopState = () => {
      if (pickingRef.current) {
        setPickingFriends(false);
        window.history.pushState({ inBattle: true }, '');
        return;
      }
      if (window.confirm('Leave this 1v1 challenge? You can rejoin from Mini Games.')) return;
      window.history.pushState({ inBattle: true }, '');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [room?.phase]);

  async function loadFriends() {
    setFriendsBusy(true);
    setFriendsErr('');
    try {
      const me = await leagueRequest('me', { action: 'friends' });
      setFriends((me?.friends || []).filter(f => f.accepted));
    } catch (e) {
      setFriendsErr(e.message || 'Could not load friends.');
    } finally {
      setFriendsBusy(false);
    }
  }

  function openFriendPicker() {
    if (!room || failed) return;
    setPickingFriends(true);
    if (friends === null && !friendsBusy) loadFriends();
  }

  async function sendInvite(friendCode) {
    setSending(friendCode);
    setFriendsErr('');
    try {
      await leagueRequest('invite', { action: 'send', code: friendCode, game, roomCode: code });
      setSent(s => ({ ...s, [friendCode]: true }));
      setPickingFriends(false);
    } catch (e) {
      setFriendsErr(e.message || 'Could not send challenge.');
    } finally {
      setSending('');
    }
  }

  if (started) return children
    ? <BattleResultContext value={claimResult}>{children({room, send, error})}</BattleResultContext>
    : <p role="status">Opening match…</p>;

  const failed = Boolean(status && !status.endsWith('…'));
  const host = room ? room.seat === 0 : Boolean(create);

  if (pickingFriends && host && !started) {
    return <Dialog onBack={() => setPickingFriends(false)}><div className="flex min-h-[340px] max-h-[65svh] flex-col gap-4 text-left">
      <div className="min-w-0 shrink-0">
        <h2 className="font-pixel text-lg leading-tight">Challenge a friend</h2>
        <p className="truncate text-xs text-slate-400">{title} · {code}</p>
      </div>

      {friendsErr && (
        <p role="alert" className="shrink-0 rounded-xl border border-amber-300/30 bg-amber-300/10 px-3 py-2 text-xs text-amber-200">
          {friendsErr}
          {friends === null && <button type="button" onClick={loadFriends} className="ml-2 cursor-pointer font-semibold underline">Retry</button>}
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
        {friendsBusy && friends === null ? (
          <FriendsPickerSkeleton />
        ) : friends && !friends.length ? (
          <div className="flex h-full min-h-[180px] flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/[.03] px-4 py-6 text-center text-sm text-slate-400">
            <p>No friends added yet.</p>
            <Link to="/mini-games/friends" className="mt-2 inline-block font-semibold text-emerald-200 underline">
              Go to Friends
            </Link>
          </div>
        ) : friends ? (
          <div className="space-y-2">
            {friends.map(f => (
              <div key={f.code} className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[.03] px-3 py-2">
                <LeagueAvatar name={f.name} photo={f.photo} />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-white">{f.name}</span>
                <button
                  type="button"
                  disabled={sending === f.code || Boolean(sent[f.code])}
                  onClick={() => sendInvite(f.code)}
                  className="min-h-8 cursor-pointer rounded-lg bg-emerald-200/15 px-3 text-xs font-bold text-emerald-200 hover:bg-emerald-200/25 disabled:cursor-default disabled:opacity-60"
                >
                  {sent[f.code] ? 'Sent' : sending === f.code ? 'Sending…' : 'Send'}
                </button>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <p className="mt-auto shrink-0 text-center text-[11px] text-slate-400">Invites stay active for 10 min on Mini Games &amp; Friends.</p>
    </div></Dialog>;
  }

  return <Dialog><div className="flex min-h-[340px] flex-col justify-between text-center">
    <Swords className="mx-auto mb-3 text-emerald-200" size={32} />
    <h2 className="font-pixel text-xl">{title} · 1v1</h2>
    <div className="my-4 rounded-2xl border border-white/10 bg-white/[.035] p-3">
      <p className="text-xs text-slate-400">Private challenge code</p>
      <p className="mt-1 select-all font-mono text-xl tracking-widest text-emerald-200">{code}</p>
      {host && <div className="mt-2.5 flex items-center justify-center gap-2">
        <button className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-200/15 px-3 text-sm font-medium text-emerald-200 hover:bg-emerald-200/25" onClick={async () => {
          const shareData = { title: `${title} · 1v1 on CrickAuction`, text: `Challenge me to ${title} 1v1 on CrickAuction! Code: ${code}`, url: link };
          if (navigator.share) {
            try { await navigator.share(shareData); return; }
            catch (err) { if (err?.name === 'AbortError') return; }
          }
          try { await navigator.clipboard.writeText(link); setCopied(true); }
          catch { setManual(true); }
        }}><Share2 size={15}/>Share link</button>
        <button className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 px-3 text-sm text-slate-200 hover:bg-white/5" onClick={async () => {
          try { await navigator.clipboard.writeText(link); setCopied(true); }
          catch { setManual(true); }
        }}><Copy size={15}/>{copied ? 'Copied' : 'Copy'}</button>
      </div>}
      {manual && <input aria-label="Invite link" className="mt-2 w-full text-sm" readOnly value={link} onFocus={e => e.target.select()} />}
      {host && canInvite && (
        <div className="mt-2.5 border-t border-white/10 pt-2.5">
          <button
            type="button"
            disabled={!room || failed}
            onClick={openFriendPicker}
            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-slate-200 hover:bg-white/5 hover:text-white disabled:cursor-default disabled:opacity-40"
          >
            <UserPlus size={14} className="text-emerald-200" aria-hidden="true" />
            Challenge a friend
          </button>
        </div>
      )}
    </div>
    {!room ? <PlayersSkeleton /> : (
      <div className="mb-4 space-y-2 text-sm" aria-live="polite">
        {[0,1].map(i => <div className="flex items-center gap-2" key={i}>
          <span className={room.online[i] ? 'size-2 rounded-full bg-emerald-300' : 'size-2 rounded-full bg-slate-500'} />
          <span className="truncate">{room.seat === i ? 'You' : room.names[i] || 'Waiting for friend…'}</span>
          <span className="ml-auto text-xs text-slate-400">{!i ? 'Host' : room.online[i] ? 'Ready' : 'Open'}</span>
        </div>)}
      </div>
    )}
    {error && <p role="alert" className="mb-3 text-xs text-amber-200">{error}</p>}
    {failed ? (
      <div className="space-y-2.5">
        <p role="status" className="text-xs text-amber-200">{status}</p>
        <button className={button} onClick={retry}>Retry</button>
      </div>
    ) : host ? (
      <button className={button} disabled={!room?.online?.[1]} onClick={() => send('start')}>Start match</button>
    ) : (
      <p className="text-sm text-emerald-200">{room ? 'Waiting for the host to start…' : status || 'Joining room…'}</p>
    )}
  </div></Dialog>;
}
