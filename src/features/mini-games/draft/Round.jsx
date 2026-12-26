import { useCountdownSound } from './useCountdownSound.js';
import { useEffect, useEffectEvent, useState } from 'react';
import { Check, Download, LockKeyhole, Plus, RotateCcw } from 'lucide-react';
import Wheel from './FranchiseWheel.jsx';
import { isOverseasPlayer } from '../../../lib/auctionDisplay.js';
import PlayerAvatarImg from '../shared/components/PlayerAvatarImg.jsx';
import { downloadMiniGameScoreCard } from '../shared/utils/shareScoreCard.js';
import { playCorrectSound, playWrongSound } from '../shared/utils/soundEffects.js';
import { availablePlayers, drawFranchises, drawRanking, randomOpenRank, scoreRanking, startRankingTimer } from './draft.js';
import { getEligiblePlayersForStat, HOL_CATEGORY_BY_ID, STAT_KEYS } from '../higher-or-lower/engine/statCategories.js';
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

function Reveal({ player, number, sound, onExpire, room, category }) {
  const [seconds, setSeconds] = useState(20);
  useCountdownSound(seconds, 20, sound && !room?.locked[room.seat]);
  const tick = useEffectEvent(left => {
    setSeconds(left);
    if (!left) onExpire?.();
  });

  const endsAt = room?.endsAt;
  useEffect(() => {
    if (!endsAt) return startRankingTimer(document, tick);
    const update = () => setSeconds(Math.max(0, Math.min(20, Math.ceil((endsAt-Date.now())/1000))));
    update();
    const timer = setInterval(update, 250);
    return () => clearInterval(timer);
  }, [endsAt]);

  const cue = category ? (category === 'Economy' ? 'Lowest economy first' : 'Highest ' + category.toLowerCase() + ' first') : null;
  return <div>
    <div className="mb-3 flex items-center justify-between gap-3 text-xs">
      <span className="truncate font-bold uppercase tracking-wider text-slate-300">{cue || `Player ${number} of 5`}</span>
      <div className="flex shrink-0 items-center gap-2.5">
        {cue && <span className="font-semibold tabular-nums text-slate-400">{number}/5</span>}
        <span role="timer" className={`font-bold tabular-nums ${seconds <= 5 ? 'text-red-400' : 'text-amber-300'}`}>{seconds}s</span>
      </div>
    </div>
    <div aria-live="polite" className="flex items-center gap-4 overflow-hidden rounded-xl border border-white/10 bg-[#12151c] p-3 text-left md:flex-col md:gap-3 md:px-5 md:py-7 md:text-center"
      style={{ backgroundImage: `linear-gradient(180deg, ${colors[player.team] || '#334155'}24 0%, transparent 65%)` }}>
      <div className="relative shrink-0">
        <PlayerAvatarImg player={player} className="size-[clamp(64px,11svh,88px)] rounded-xl bg-black/40 object-cover object-top md:size-36 lg:size-40" />
        {colors[player.team] && <img src={`/logos/${player.team}.svg`} alt="" className="absolute -bottom-1 -right-1 size-7 rounded-full bg-white p-1 md:size-10" />}
      </div>
      <div className="min-w-0 md:mt-1">
        <h2 className="break-words text-lg font-extrabold leading-tight tracking-tight text-white md:text-2xl">{player.name}</h2>
        <p className="mt-1 text-xs font-medium text-slate-400 md:text-sm">{[player.team || player.country, player.role].filter(Boolean).join(' · ')}</p>
      </div>
    </div>
    <div className="mt-3 h-0.5 overflow-hidden bg-white/10">
      <div className={`h-full origin-left motion-safe:transition-transform motion-safe:duration-200 ${seconds <= 5 ? 'bg-red-400' : 'bg-amber-300'}`} style={{ transform: `scaleX(${seconds / 20})` }} />
    </div>
    <p className="mt-2.5 text-center text-xs text-slate-400">{room?.locked[room.seat] ? 'Rank locked. Waiting for your friend…' : number === 5 ? 'One slot left.' : 'Choose a rank to lock in.'}</p>
  </div>;
}

export default function Round({ ranking, title, restart, sound, room, send, statPlayers }) {
  const [setup] = useState(() => {
    if (room) return { draw: [], stat: null };
    if (!ranking) return { draw: drawFranchises(), stat: null };
    if (statPlayers?.length) {
      const stat = STAT_KEYS[Math.floor(Math.random() * STAT_KEYS.length)];
      const pool = getEligiblePlayersForStat(statPlayers, stat).filter(p =>
        p.m >= 15 && p[stat] > 0 && (stat !== 'econ' || p.w >= 10));
      const values = new Map(pool.map(p => [p.id, p[stat]]));
      return { stat, draw: drawRanking(Math.random, values).map(p => ({ ...p, value: values.get(p.id) })) };
    }
    return { draw: drawRanking(), stat: null };
  });
  const { draw, stat } = setup;
  const statCategory = room?.category ?? HOL_CATEGORY_BY_ID.get(stat)?.label;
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
  const rankingAnswer = done && ranking && stat
    ? [...draw].sort((a, b) => stat === 'econ' ? a.value - b.value : b.value - a.value)
    : null;
  const rankingScore = rankingAnswer ? scoreRanking(picks, rankingAnswer) : null;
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
    <div className="flex flex-wrap items-center justify-center gap-2 md:justify-between md:mb-4">
      <h1 className="sr-only md:not-sr-only md:font-pixel md:text-3xl">{title}</h1>
    </div>
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-4 md:items-stretch">
      <section className={`${panel} flex flex-col ${!ranking && !done ? 'max-md:h-[clamp(305px,40svh,355px)] max-md:overflow-hidden md:min-h-[380px]' : ''}`}>
        {done ? <>
          <h2 role="status" className="font-pixel text-2xl text-emerald-200">{ranking ? 'Ranking locked' : 'Your XI is ready'}</h2>
          {rating && <Rating rating={rating} defaultOpen />}
          {rankingScore != null && <div className="my-4 border-y border-white/10 py-4">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">{statCategory}</span>
              <span className="font-pixel text-4xl leading-none text-white">
                {rankingScore}<span className="ml-1 font-sans text-sm font-medium text-slate-400">/100</span>
              </span>
            </div>
            <div className="mt-3 h-1 overflow-hidden bg-white/10">
              <div className="h-full origin-left bg-emerald-300" style={{ transform: `scaleX(${rankingScore / 100})` }} />
            </div>
          </div>}
          <p className="my-2 text-sm md:my-4 text-slate-300">{ranking ? 'Your top five are in. Share your list with friends.' : 'Save your playing XI and challenge a friend to build theirs.'}</p>
          <div className="mt-auto pt-2">
            <button disabled={saving} onClick={download} className={action + ' w-full bg-emerald-200 text-black'}><Download size={17} />{saving ? 'Preparing image…' : ranking ? 'Download result' : 'Download XI'}</button>
            {error && <p role="alert">Couldn’t save the image. Try again.</p>}
            <button onClick={restart} className={action + ' mt-2 w-full bg-white/10'}><RotateCcw size={16} />Play again</button>
          </div>
        </> : ranking ? <Reveal key={current.id} player={current} number={index + 1} room={room} category={statCategory} sound={sound}
          onExpire={() => pick(current, randomOpenRank(slots), true)} /> : locked ? <div className="my-auto flex min-h-24 items-center gap-3"><Player player={slots[index]} /><LockKeyhole className="ml-auto text-slate-500" size={16} /></div> : phase === 'choose' ? (() => {
          const choices = room?.choices ?? availablePlayers(current, picks);
          return <>
            <div role="status" className="flex items-center gap-2.5 border-b border-white/10 pb-3">
              <img src={current.logo} alt="" className="size-8 shrink-0 md:size-9" />
              <div className="min-w-0 flex-1">
                <h2 className="font-pixel text-sm text-white md:text-lg">{current.id} · {position}</h2>
                <p className="text-xs text-slate-400">{overseas === 4 ? 'Overseas limit reached — Indian players only.' : 'Pick one player. Picks are final.'}</p>
              </div>
              <span className="shrink-0 text-xs font-semibold tabular-nums text-slate-400">#{picks.length + 1}</span>
            </div>
            <div className="relative mt-1 min-h-0 flex-1">
              <div className="h-full divide-y divide-white/[.07] overflow-y-auto pb-6 md:max-h-[48dvh]">
                {choices.map(p => <button key={p.id} onClick={() => pick(p, picks.length)} className="flex w-full cursor-pointer items-center gap-3 px-1 py-2.5 transition-colors hover:bg-white/[.04] active:bg-white/[.07]"><Player player={p} /><Plus className="ml-auto shrink-0 text-slate-500" size={17} /></button>)}
              </div>
              {choices.length > 5 && <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[#0c0d10] to-transparent" />}
            </div>
          </>;
        })() : <>
          <div className="mb-1 text-center">
            <h2 className="font-pixel text-base text-white md:text-lg">{picks.length === 10 ? 'Final pick' : position}</h2>
            <p className="text-xs font-medium text-slate-400">Slot #{picks.length + 1} of 11</p>
          </div>
          <Wheel automatic={!!room} team={current} spinning={phase === 'spinning'} sound={sound} onSpin={setPhase} />
          <p className="mt-auto text-center text-xs text-slate-400 md:text-sm">Remember to pick a wicketkeeper.</p>
        </>}
      </section>
      <section className={ranking ? panel : 'min-w-0 rounded-2xl border border-white/10 bg-[#0c0d10] p-3 md:rounded-3xl md:p-5'}>
        <div className="mb-2 flex items-baseline justify-between gap-2 md:mb-3">
          <h2 className="font-pixel text-base md:text-lg">{ranking ? 'Your top five' : 'Your XI'}</h2>
          {!ranking && <span className="text-xs font-semibold tabular-nums text-slate-400">{picks.length}/11 · {overseas}/4 OS</span>}
        </div>
        <ol className={ranking ? 'divide-y divide-white/[.07]' : compactXI ? 'grid grid-cols-2 gap-x-2 md:block md:divide-y md:divide-white/[.07]' : 'divide-y divide-white/[.07]'}>
          {slots.map((p, i) => <li key={i} style={ranking ? { '--rank': rankColors[i] } : undefined}>
            {!ranking ? <div className={`flex items-center md:gap-2.5 md:text-sm ${compactXI ? 'h-10 gap-1 overflow-hidden text-xs leading-tight max-md:border-b max-md:border-white/[.07] md:h-[clamp(36px,5.6dvh,48px)]' : 'h-10 gap-2 text-[13px] md:h-[clamp(36px,5.6dvh,48px)]'} ${i === picks.length ? 'bg-white/[.04] px-1 text-white' : 'px-1 text-slate-400'}`}>
              <span className="w-4 shrink-0 text-center text-xs font-bold tabular-nums md:w-6">{i+1}</span>
              {p ? <>
                <PlayerAvatarImg player={p} className={`size-6 shrink-0 rounded-lg object-cover md:size-7 ${compactXI ? 'max-md:hidden' : ''}`} />
                <span className="min-w-0 flex-1 truncate font-semibold text-white" title={p.name}>{p.name}</span>
                <span className={compactXI ? "hidden text-xs md:inline" : "text-xs"}>{p.country}</span>
                <img src={`/logos/${p.team}.svg`} alt={p.team} className="size-5 shrink-0 md:size-6" />
              </> : <span className="min-w-0 flex-1 truncate">{positions[i]}</span>}
            </div> : p ? <div className="flex min-h-14 items-center gap-3 py-2 md:min-h-16">
              <span className="w-6 shrink-0 text-center font-pixel text-lg text-[var(--rank)]">{i+1}</span>
              <Player player={p} />
              {rankingAnswer?.[i]?.id === p.id
                ? <Check className="ml-auto shrink-0 text-emerald-300" size={15} aria-label="Exact spot" />
                : <LockKeyhole className="ml-auto shrink-0 text-slate-600" size={14} />}
            </div> : <button disabled={locked} aria-label={`Lock ${current.name} at rank ${i+1}`} onClick={() => pick(current, i)} className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-lg px-1 py-2 text-sm text-slate-400 transition-colors hover:bg-white/[.04] hover:text-white active:bg-white/[.07] disabled:cursor-default disabled:opacity-50 md:min-h-16">
              <span className="w-6 shrink-0 text-center font-pixel text-lg text-[var(--rank)]">{i+1}</span>
              <span>Place here</span>
              <Plus className="ml-auto shrink-0 text-slate-500" size={17} />
            </button>}
          </li>)}
        </ol>
      </section>
    </div>
  </>;
}
