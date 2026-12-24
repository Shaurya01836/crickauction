import { Fragment, useEffect, useRef, useState } from 'react';
import { Copy, Share2, Swords } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useBattle } from './useBattle.js';
import { BattleResultContext } from '../shared/hooks/useResultEffects.js';
import { saveLastRoom, clearLastRoom } from '../../../lib/lastRoom.js';

const button = 'inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-200 px-4 text-sm font-bold text-black disabled:cursor-default disabled:opacity-50';

export default function BattleLobby({game, code, uid, create, title, dialog = Fragment, children}) {
  const Dialog = dialog;
  const navigate = useNavigate();
  const {room, status, error, ended, send, retry} = useBattle(game, code, uid, create, !children);
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const playedMatch = useRef(null);
  function claimResult() {
    if (playedMatch.current === room.match) return false;
    playedMatch.current = room.match;
    return true;
  }
  const path = '/mini-games/' + game + '?battle=' + code;
  const link = window.location.origin + path;
  const started = room && room.phase !== 'waiting';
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
      if (window.confirm('Leave this 1v1 challenge? You can rejoin from Mini Games.')) return;
      window.history.pushState({ inBattle: true }, '');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [room?.phase]);

  if (status || !room) return <Dialog><div className="space-y-4 py-5 text-center">
    <p role="status">{status}</p>
    {status && !status.endsWith('…') && <button className={button} onClick={retry}>Retry</button>}
  </div></Dialog>;
  if (started) return children
    ? <BattleResultContext value={claimResult}>{children({room, send, error})}</BattleResultContext>
    : <p role="status">Opening match…</p>;
  const host = room.seat === 0;
  return <Dialog><div className="text-center">
    <Swords className="mx-auto mb-3 text-emerald-200" size={32} />
    <h2 className="font-pixel text-xl">{title} · 1v1</h2>
    <div className="my-4 rounded-2xl border border-white/10 bg-white/[.035] p-3">
      <p className="text-xs text-slate-400">Private challenge code</p>
      <p className="mt-1 select-all font-mono text-xl tracking-widest text-emerald-200">{code}</p>
      {host && <div className="mt-2 flex items-center justify-center gap-2">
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
      {manual && <input aria-label="Invite link" className="w-full text-sm" readOnly value={link} onFocus={e => e.target.select()} />}
    </div>
    <div className="mb-4 space-y-2 text-sm" aria-live="polite">
      {[0,1].map(i => <div className="flex items-center gap-2" key={i}>
        <span className={room.online[i] ? 'size-2 rounded-full bg-emerald-300' : 'size-2 rounded-full bg-slate-500'} />
        <span className="truncate">{room.seat === i ? 'You' : room.names[i] || 'Waiting for friend…'}</span>
        <span className="ml-auto text-xs text-slate-400">{!i ? 'Host' : room.online[i] ? 'Ready' : 'Open'}</span>
      </div>)}
    </div>
    {error && <p role="alert">{error}</p>}
    {host ? <button className={button} disabled={!room.online[1]} onClick={() => send('start')}>Start match</button>
      : <p className="text-sm text-emerald-200">Waiting for the host to start…</p>}
  </div></Dialog>;
}
