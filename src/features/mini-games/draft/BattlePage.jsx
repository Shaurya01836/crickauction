import BattleSetup from './BattleSetup.jsx';
import Round from './Round.jsx';
import BattleLobby from './BattleLobby.jsx';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, Download, Trophy } from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext.jsx';
import PlayerAvatarImg from '../shared/components/PlayerAvatarImg.jsx';
import { downloadComparison } from './downloadComparison.js';
import { playDefeatSound, playVictoryFanfare, triggerRibbonCelebration } from '../shared/utils/soundEffects.js';

const button = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-200 px-4 text-sm font-bold text-black hover:bg-emerald-100 disabled:cursor-default disabled:opacity-50';
const validCode = /^[A-F0-9]{10}$/;

export default function BattlePage({code, ranking, title, sound}) {
  const { user } = useAuth();
  const { state } = useLocation();
  const game = ranking ? 'blind-ranking' : 'franchise-roulette';
  if (!user || !validCode.test(code)) return <LobbyDialog>
    <BattleSetup title={title} ranking={ranking} />
  </LobbyDialog>;
  return <BattleLobby key={user.uid} uid={user.uid} game={game} code={code} title={title} create={state?.create === true} dialog={LobbyDialog}>
    {({room, send, error}) => {
      const rival = 1-room.seat;
      return <div className="space-y-3 py-2">
        {error && <p role="alert" className="text-sm text-amber-200">{error}</p>}
        {room.phase === 'done' ? <Results room={room} title={title} sound={sound} send={send} /> : <>
          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[.03] px-3 py-2 text-xs">
            <span className="font-pixel text-emerald-200">1v1</span>
            <span className="truncate">{room.names[rival]} · {!room.online[rival] ? 'Offline' : room.locked[rival] ? 'Locked in' : 'Choosing'}</span>
            {room.locked[room.seat] && <span className="shrink-0 text-emerald-200">Pick locked</span>}
            {!ranking && <Timer endsAt={room.endsAt} />}
          </div>
          <Round key={room.match + room.round} room={room} send={send} sound={sound} ranking={ranking} title={title} />
        </>}
      </div>;
    }}
  </BattleLobby>;
}

function LobbyDialog({children}) {
  const ref = useRef(null);
  const navigate = useNavigate();
  useEffect(() => { ref.current.showModal(); }, []);
  return <dialog ref={ref} aria-label="Private challenge" onCancel={() => navigate('/mini-games')}
    className="m-auto w-[calc(100%-1.5rem)] max-w-sm rounded-3xl border border-white/10 bg-[#0c0d10] p-4 text-white shadow-2xl backdrop:bg-black/75 sm:p-5 has-[section[data-results]]:max-w-2xl">
    <Link to="/mini-games" className="mb-2 inline-flex min-h-10 items-center gap-1 text-sm text-slate-300 hover:text-white"><ArrowLeft size={16} /> Back</Link>
    {children}
  </dialog>;
}

function Timer({endsAt}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  const left = Math.max(0, Math.ceil((endsAt-now)/1000));
  return <span role="timer" className={left <= 5 ? 'text-red-300' : 'text-emerald-200'}>{left}s</span>;
}

function Results({room, title, sound, send}) {
  const {winner, slots, seat, rematch} = room;
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const canvasRef = useRef(null);
  const rival = 1 - seat;
  const ranking = room.game === 'blind-ranking';
  const youWon = winner === seat;
  const rivalWon = winner === rival;
  const isDraw = winner == null;

  useEffect(() => {
    if (isDraw) return;
    if (youWon) {
      if (sound) playVictoryFanfare();
      triggerRibbonCelebration(canvasRef.current);
    } else if (sound) {
      playDefeatSound();
    }
  }, [room.match, isDraw, youWon, sound]);
  const outcome = isDraw ? 'Draw' : youWon ? 'You win' : room.names[rival] + ' wins';
  const outcomeColor = isDraw ? 'text-slate-100' : youWon ? 'text-emerald-200' : 'text-amber-200';

  const vals = room.scores
    ? [room.scores[seat], room.scores[rival]]
    : room.ratings
      ? [room.ratings[seat].total, room.ratings[rival].total]
      : null;
  const margin = vals && !isDraw
    ? room.scores
      ? `Won by ${Math.abs(vals[0] - vals[1])} pts`
      : `Won by ${Math.abs(vals[0] - vals[1]).toFixed(1)} rating`
    : vals && isDraw ? 'Dead heat' : '';

  return <section data-results className="space-y-3">
    <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 h-full w-full" />
    <div role="status" className="rounded-2xl border border-white/10 bg-[#0c0d10] px-4 py-4 text-center md:rounded-3xl">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">{title} · 1v1</p>
      <div className="mt-1.5 flex items-center justify-center gap-2">
        {!isDraw && <Trophy aria-hidden="true" className={youWon ? 'text-emerald-200' : 'text-amber-200'} size={22} />}
        <h1 className={'break-words font-pixel text-2xl sm:text-3xl ' + outcomeColor}>{outcome}</h1>
      </div>
      {margin && <p className="mt-1 text-xs text-slate-400">{margin}</p>}
    </div>

    {vals && <div className="grid grid-cols-2 gap-2.5">
      {[seat, rival].map((s, idx) => {
        const won = winner === s;
        const score = vals[idx];
        const display = room.ratings ? score.toFixed(1) : score;
        return <div key={s} className={'rounded-2xl border bg-[#0c0d10] p-3.5 sm:p-4 md:rounded-3xl ' + (won ? 'border-emerald-200/35' : 'border-white/10')}>
          <div className="flex items-center justify-between gap-2">
            <span className={'truncate text-xs font-semibold uppercase tracking-wider ' + (idx === 0 ? 'text-emerald-200' : 'text-amber-200')}>
              {idx === 0 ? 'You' : room.names[rival]}
            </span>
            {won && <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-emerald-200">Win</span>}
          </div>
          <div className="mt-2 flex items-baseline gap-1 font-pixel text-3xl leading-none tabular-nums text-white sm:text-4xl">
            {display}<span className="font-sans text-xs font-medium text-slate-400 sm:text-sm">/100</span>
          </div>
          <div className="mt-3 h-1 overflow-hidden bg-white/10">
            <div className={'h-full origin-left ' + (won ? 'bg-emerald-300' : 'bg-white/35')} style={{ transform: `scaleX(${Math.max(0, Math.min(1, score / 100))})` }} />
          </div>
        </div>;
      })}
    </div>}

    {room.ratings && <details className="rounded-2xl border border-white/10 bg-[#0c0d10] px-4 py-3 text-xs text-slate-300 md:rounded-3xl">
      <summary className="cursor-pointer select-none font-semibold uppercase tracking-wider text-slate-300 hover:text-white">Rating breakdown</summary>
      <div className="mt-3 space-y-2 border-t border-white/10 pt-3">
        {[['Quality (40%)', 'quality'], ['Position fit (35%)', 'position'], ['Bowling (15%)', 'bowling'], ['Balance (10%)', 'balance']].map(([label, key]) => {
          const mine = room.ratings[seat][key];
          const theirs = room.ratings[rival][key];
          return <div key={key} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 tabular-nums">
            <span className={'text-right font-semibold ' + (mine > theirs ? 'text-emerald-200' : 'text-slate-300')}>{mine}</span>
            <span className="min-w-[6.5rem] text-center text-[11px] text-slate-500">{label}</span>
            <span className={'text-left font-semibold ' + (theirs > mine ? 'text-amber-200' : 'text-slate-300')}>{theirs}</span>
          </div>;
        })}
      </div>
      <p className="mt-3 text-[11px] text-slate-500">Position fit uses IPL innings from <a href="https://cricsheet.org/" target="_blank" rel="noreferrer" className="underline">Cricsheet</a> (2008–2026), with roles for limited data.</p>
    </details>}

    <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0c0d10] md:rounded-3xl">
      <div className="grid grid-cols-2 border-b border-white/10 text-[11px] font-bold uppercase tracking-wider">
        <div className={'truncate px-3 py-2.5 text-emerald-200 ' + (youWon ? 'bg-emerald-200/[.04]' : '')}>
          {ranking ? 'Your top five' : 'Your XI'}
        </div>
        <div className={'truncate border-l border-white/10 px-3 py-2.5 text-amber-200 ' + (rivalWon ? 'bg-amber-200/[.04]' : '')}>
          {room.names[rival]}
        </div>
      </div>
      {slots[seat].map((_, i) => <div key={i} className="grid grid-cols-2 border-t border-white/[.07] first:border-t-0">
        {[seat, rival].map((s, col) => {
          const p = slots[s][i];
          const won = winner === s;
          return <div key={col} className={'flex min-w-0 items-center gap-2 px-2.5 py-2 text-xs sm:px-3 sm:py-2.5 sm:text-sm ' + (col === 1 ? 'border-l border-white/10 ' : '') + (won ? 'bg-emerald-200/[.02]' : '')}>
            <span className={'w-4 shrink-0 text-center text-[11px] font-bold tabular-nums ' + (i === 0 ? 'text-amber-300' : 'text-slate-500')}>{i + 1}</span>
            <PlayerAvatarImg player={p} className="size-6 shrink-0 rounded-lg object-cover sm:size-7" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold text-white">{p.name}</div>
              <div className="truncate text-[11px] text-slate-400">{[p.team || p.country, p.automatic && 'auto'].filter(Boolean).join(' · ')}</div>
            </div>
            {ranking && room.exactSpots?.[s]?.[i] && <Check className="shrink-0 text-emerald-300" size={14} aria-label="Exact spot" />}
          </div>;
        })}
      </div>)}
    </div>

    <div className="flex flex-wrap gap-2">
      <button className={button + ' flex-1'} disabled={rematch[seat] || !room.online[rival]} onClick={() => send('rematch')}>
        {!room.online[rival] ? 'Friend offline' : rematch[seat] ? 'Waiting…' : rematch[rival] ? 'Accept rematch' : 'Rematch'}
      </button>
      <button disabled={saving} className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-white/10 px-4 text-sm font-semibold text-white hover:bg-white/15 disabled:cursor-default disabled:opacity-50" onClick={async () => {
        setSaving(true);
        setFailed(false);
        try { await downloadComparison(room, title); } catch { setFailed(true); } finally { setSaving(false); }
      }}><Download size={16}/>{saving ? 'Saving…' : 'Download'}</button>
    </div>
    {failed && <p role="alert" className="text-center text-xs text-amber-200">Couldn’t download the comparison.</p>}
    <Link className="block pt-1 text-center text-sm text-slate-400 hover:text-white" to="?battle=play">New challenge</Link>
  </section>;
}
