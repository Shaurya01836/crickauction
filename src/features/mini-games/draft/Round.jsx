import { useEffect, useEffectEvent, useState } from 'react';
import { Download, LockKeyhole, Plus, RotateCcw } from 'lucide-react';
import Wheel from './FranchiseWheel.jsx';
import { isOverseasPlayer } from '../../../lib/auctionDisplay.js';
import PlayerAvatarImg from '../shared/components/PlayerAvatarImg.jsx';
import { downloadMiniGameScoreCard } from '../shared/utils/shareScoreCard.js';
import { playCorrectSound, playTickSound, playWrongSound } from '../shared/utils/soundEffects.js';
import { availablePlayers, drawFranchises, drawRanking, randomOpenRank, startRankingTimer } from './draft.js';
import { TEAMS } from '../../../data/teams.js';
import { colors } from './wheel.js';
import { rateXI } from './rouletteRating.js';
import Rating from './Rating.jsx';

const panel = 'min-w-0 rounded-2xl border border-white/10 bg-[#0c0d10] p-3 md:rounded-3xl md:p-6';
const action = 'flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold cursor-pointer transition hover:brightness-110 active:scale-95 disabled:opacity-60';

function Player({ player }) {
  return <>
    <PlayerAvatarImg player={player} className="size-8 shrink-0 rounded-lg md:size-10 bg-white/5 object-cover" />
    <span className="min-w-0 text-left">
      <strong className="block break-words text-[13px] leading-tight md:text-sm">{player.name}</strong>
      <span className="block text-[11px] leading-tight text-slate-400 md:text-xs">{[player.role, player.country, player.team].filter(Boolean).join(' · ')}</span>
    </span>
  </>;
}

const positions = [
  'First opener', 'Second opener', 'Top order', 'Middle order', 'Middle order',
  'Finisher', 'All-rounder', 'Bowler', 'Bowler', 'Bowler', 'Bowler',
];

const rankColors = ['#fcd34d', '#cbd5e1', '#f6a46c', '#8c9bb1', '#8c9bb1'];

function Reveal({ player, number, sound, onExpire, room }) {
  const [seconds, setSeconds] = useState(20);
  const tick = useEffectEvent(left => {
    setSeconds(left);
    if (!left) onExpire?.();
    else if (sound && left <= 5) playTickSound(left <= 3);
  });

  const endsAt = room?.endsAt;
  useEffect(() => {
    if (!endsAt) return startRankingTimer(document, tick);
    const update = () => setSeconds(Math.max(0, Math.min(20, Math.ceil((endsAt-Date.now())/1000))));
    update();
    const timer = setInterval(update, 250);
    return () => clearInterval(timer);
  }, [endsAt]);

  return <div className="text-center">
    <div className="mb-2 flex items-center justify-between text-xs md:mb-4 font-bold uppercase tracking-widest text-amber-200">
      {room ? (room.category === 'Economy' ? 'Lowest economy first' : 'Highest ' + room.category.toLowerCase() + ' first') : `Player ${number} of 5`}
      <span role="timer" className={`rounded-lg px-2 py-1 text-sm tabular-nums normal-case ${seconds <= 5 ? 'bg-red-400/15 text-red-300' : 'bg-amber-300/10'}`}>{seconds}s</span>
    </div>
    <div aria-live="polite" className="relative isolate flex items-center gap-4 overflow-hidden rounded-2xl border border-white/15 p-2 md:p-3 text-left md:flex-col md:gap-3 md:py-6 md:text-center"
      style={{ background: `radial-gradient(ellipse at 20% 0%, ${colors[player.team] || '#745422'}99, transparent 80%), #11141b` }}>
      <span aria-hidden="true" className="absolute -right-3 -top-8 -z-10 rotate-12 font-pixel text-[10rem] leading-none text-white/5">?</span>
      <div className="relative shrink-0">
        <PlayerAvatarImg player={player} className="size-[clamp(56px,10svh,88px)] rounded-xl bg-black/30 object-cover object-top shadow-xl ring-1 ring-white/20 md:size-36 lg:size-40" />
        {colors[player.team] && <img src={`/logos/${player.team}.svg`} alt="" className="absolute -bottom-1 -right-2 size-7 rounded-full bg-white p-1 md:size-11" />}
      </div>
      <div className="min-w-0 md:mt-2">
        <h2 className="break-words text-base font-black leading-tight tracking-tight md:text-2xl">{player.name}</h2>
        <p className="mt-1 text-xs font-semibold text-slate-300 md:text-sm">{player.team || player.country} · {player.role}</p>
      </div>
    </div>
    <div className="mt-2 h-1 overflow-hidden md:mt-3 rounded-full bg-white/10">
      <div className={`h-full origin-left motion-safe:transition-transform ${seconds <= 5 ? 'bg-red-400' : 'bg-amber-300'}`} style={{ transform: `scaleX(${seconds / 20})` }} />
    </div>
    <p className="mt-2 text-xs text-slate-300 md:mt-3 md:text-sm">{room?.locked[room.seat] ? 'Rank locked. Waiting for your friend…' : number === 5 ? 'Last player. One spot left.' : 'Pick a rank or the timer will choose for you.'}</p>
  </div>;
}

export default function Round({ ranking, title, restart, sound, room, send }) {
  const [draw] = useState(() => room ? [] : ranking ? drawRanking() : drawFranchises());
  const [localSlots, setSlots] = useState(() => Array(draw.length).fill(null));
  const slots = room?.mine ?? localSlots;
  const locked = room?.locked[room.seat];
  const [phase, setPhase] = useState(room && room.deadline - room.now < 27000 ? 'choose' : 'ready');
  const [error, setError] = useState(false);
  const picks = slots.filter(Boolean);
  const index = room?.round ?? picks.length;
  const current = room ? room.current ?? TEAMS.find(t => t.id === room.team) : draw[index];
  const position = positions[index];
  const done = !room && !current;
  const rating = done && !ranking ? rateXI(picks) : null;
  const compactXI = !ranking && !done;
  const [saving, setSaving] = useState(false);
  const overseas = picks.filter(p => isOverseasPlayer(p)).length;

  function pick(player, index, expired = false) {
    if (locked || slots[index] || (!ranking && phase !== 'choose')) return;
    if (room) {
      send('pick', ranking ? index : player.id);
      if (sound) playCorrectSound();
      return;
    }
    const next = [...slots];
    next[index] = player;
    setSlots(previous => previous === slots ? next : previous);
    if (sound) {
      if (expired) playWrongSound();
      else playCorrectSound();
    }
    setPhase('ready');
  }

  async function download() {
    setSaving(true);
    setError(false);
    try {
      await downloadMiniGameScoreCard({ gameTitle: title, lineup: picks, colors, rankColors, rating },
        ranking ? 'blind-ranking.png' : 'franchise-roulette.png');
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  return <>
    <div className="mb-2 flex flex-wrap items-center justify-center gap-2 md:mb-5 md:justify-between">
      <h1 className="sr-only md:not-sr-only md:font-pixel md:text-3xl">{title}</h1>
      <span className="text-xs font-bold tabular-nums text-slate-300 md:text-sm">{ranking ? room ? `Player ${index+1} of 5` : <span className="hidden md:inline">No swaps</span> : `${picks.length}/11 picked · ${overseas}/4 overseas`}</span>
    </div>
    <div className="grid grid-cols-1 items-start gap-2 md:grid-cols-2 md:gap-4">
      <section className={panel}>
        {done ? <>
          <h2 role="status" className="font-pixel text-2xl text-emerald-200">{ranking ? 'Ranking locked' : 'Your XI is ready'}</h2>
          {rating && <Rating rating={rating} />}
          <p className="my-2 text-sm md:my-4 text-slate-300">{ranking ? 'Your top five are in. Share your list with friends.' : 'Save your playing XI and challenge a friend to build theirs.'}</p>
          <button disabled={saving} onClick={download} className={action + ' w-full bg-emerald-200 text-black'}><Download size={17} />{saving ? 'Preparing image…' : ranking ? 'Download result' : 'Download XI'}</button>
          {error && <p role="alert">Couldn’t save the image. Try again.</p>}
          <button onClick={restart} className={action + ' mt-2 w-full bg-white/10'}><RotateCcw size={16} />Play again</button>
        </> : ranking ? <Reveal key={current.id} player={current} number={index + 1} room={room} sound={sound}
          onExpire={() => pick(current, randomOpenRank(slots), true)} /> : locked ? <div className="flex min-h-24 items-center gap-3"><Player player={slots[index]} /><LockKeyhole className="ml-auto text-emerald-200" size={18} /></div> : phase === 'choose' ? <>
          <h2 role="status" className="flex items-center gap-2 rounded-xl border-l-4 bg-white/5 p-2 font-pixel text-sm md:text-lg" style={{ borderColor: colors[current.id] }}><img src={current.logo} alt="" className="size-8 md:size-10" />{current.id} · {position} (#{picks.length + 1})</h2>
          <p className="my-3 text-xs text-slate-400">{overseas === 4 ? 'Overseas limit reached. Indian players only.' : 'Choose a player for this spot. Your pick is final.'}</p>
          <div className="max-h-[46dvh] space-y-1 overflow-y-auto md:max-h-[48dvh] md:space-y-2">
            {(room?.choices ?? availablePlayers(current, picks)).map(p => <button key={p.id} onClick={() => pick(p, picks.length)} className="flex w-full cursor-pointer items-center gap-3 rounded-xl bg-white/5 p-2 hover:bg-cyan-200/10"><Player player={p} /><Plus className="ml-auto shrink-0 text-cyan-200" size={18} /></button>)}
          </div>
        </> : <>
          <h2 className="text-center font-pixel text-base text-cyan-200 md:text-lg">{picks.length === 10 ? 'Bonus spin' : 'Spin'} · {position} (#{picks.length + 1})</h2>
          <Wheel automatic={!!room} team={current} spinning={phase === 'spinning'} sound={sound} onSpin={setPhase} />
          <p className="text-center text-xs text-slate-300 md:text-sm"><span className="hidden md:inline">Each spin fills the next spot in your XI. </span>Remember to pick a wicketkeeper.</p>
        </>}
      </section>
      <section className={ranking ? panel : 'min-w-0 rounded-2xl border border-white/10 bg-[#0c0d10] p-3 md:rounded-3xl md:px-4'}>
        <h2 className={`mb-2 font-pixel text-base md:mb-3 md:text-lg ${compactXI ? 'max-md:sr-only' : ''}`}>{ranking ? 'Your top five' : 'Your XI'}</h2>
        <ol className={ranking ? 'space-y-1.5 md:space-y-2' : compactXI ? 'grid grid-cols-2 gap-x-2 md:block' : ''}>
          {slots.map((p, i) => <li key={i} style={ranking ? { '--rank': rankColors[i] } : undefined}>
            {!ranking ? <div className={`flex items-center border-b border-white/5 md:gap-2 md:text-sm ${compactXI ? 'min-h-[clamp(28px,4.8svh,44px)] gap-1 text-xs leading-tight md:min-h-0' : 'h-9 gap-2 text-[13px]'} md:h-[clamp(32px,5.6dvh,48px)] ${i === picks.length ? 'bg-cyan-300/5 text-cyan-200' : 'text-slate-400'}`}>
              <span className="w-4 shrink-0 text-center text-xs font-bold tabular-nums md:w-6">{i+1}</span>
              {p ? <>
                <PlayerAvatarImg player={p} className={`size-6 shrink-0 rounded-lg object-cover md:size-7 ${compactXI ? 'max-md:hidden' : ''}`} />
                <span className="min-w-0 flex-1 break-words font-semibold text-white md:truncate" title={p.name}>{p.name}</span>
                <span className={compactXI ? "hidden text-xs md:inline" : "text-xs"}>{p.country}</span>
                <img src={`/logos/${p.team}.svg`} alt={p.team} className="size-5 shrink-0 md:size-6" />
              </> : positions[i]}
            </div> : p ? <div className="flex min-h-12 items-center gap-2 rounded-xl border-l-2 border-[var(--rank)] bg-white/5 px-2 py-1 md:min-h-14 md:gap-3 md:py-2">
              <span className="w-6 shrink-0 text-center font-pixel text-[var(--rank)]">{i+1}</span>
              <Player player={p} />
              <LockKeyhole className="ml-auto mr-1 shrink-0 text-slate-500" size={14} />
            </div> : <button disabled={locked} aria-label={`Lock ${current.name} at rank ${i+1}`} onClick={() => pick(current, i)} className="flex min-h-12 w-full md:min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-white/10 bg-white/[.025] px-2 text-sm text-slate-300 transition-colors hover:border-[var(--rank)] hover:bg-white/5 active:bg-white/10">
              <span className="grid size-9 place-items-center rounded-lg bg-white/5 font-pixel text-lg text-[var(--rank)]">{i+1}</span>
              Lock in here <Plus className="ml-auto mr-2 text-[var(--rank)]" size={18} />
            </button>}
          </li>)}
        </ol>
        {room?.other?.length > 0 && <details className="mt-3 text-xs text-slate-300">
          <summary className="cursor-pointer py-2">Friend’s picks ({room.other.length})</summary>
          <ol>{room.other.map((p,i) => <li className="py-1" key={p.id}>{i+1}. {p.name} · {p.team}</li>)}</ol>
        </details>}
      </section>
    </div>
  </>;
}
