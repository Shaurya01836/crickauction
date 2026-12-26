import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, RotateCcw, Swords, Trophy, Volume2, VolumeX } from 'lucide-react';
import PageBackground from '../../../components/PageBackground.jsx';
import useDocumentTitle from '../../../hooks/useDocumentTitle.js';
import { useAuth } from '../../../contexts/AuthContext.jsx';
import MiniGameHeader from '../shared/components/MiniGameHeader.jsx';
import ShareScoreButton from '../shared/components/ShareScoreButton.jsx';
import PlayerAvatarImg from '../shared/components/PlayerAvatarImg.jsx';
import SoloStatGame from '../shared/components/SoloStatGame.jsx';
import { useBattleCountdown, useSoloCountdown } from '../shared/hooks/useStatTimers.js';
import { useResultEffects } from '../shared/hooks/useResultEffects.js';
import BattleLobby from '../draft/BattleLobby.jsx';
import BattleSetup from '../draft/BattleSetup.jsx';
import {
  drawStatLadder,
  formatLadderValue,
  STAT_LADDER_ROUNDS,
  STAT_LADDER_TIMER_MS,
} from './statLadder.js';
import { getGameAudioContext, playClickSound } from '../shared/utils/soundEffects.js';
import { warmAudioWhenIdle } from '../../../lib/warmAudioWhenIdle.js';
import StatGameBottomAd from '../shared/components/StatGameBottomAd.jsx';
import DesktopAd from '../shared/components/DesktopAd.jsx';
import useDesktopAds from '../shared/hooks/useDesktopAds.js';

const card = 'rounded-2xl border border-white/10 bg-[#0c0d10] p-4 sm:p-5 md:rounded-3xl';
const primaryBtn = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-200 px-4 text-sm font-bold text-black hover:bg-emerald-100 disabled:cursor-default disabled:opacity-50';
const secondaryBtn = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-white/10 px-4 text-sm font-semibold text-white hover:bg-white/15 disabled:cursor-default disabled:opacity-50';
const validCode = /^[A-F0-9]{10}$/;

function RoundPips({ round, total }) {
  return <div className="flex items-center gap-1.5" aria-label={`Pick ${round + 1} of ${total}`}>
    {Array.from({ length: total }, (_, i) => (
      <span
        key={i}
        className={`h-1.5 rounded-full transition-all duration-200 ${
          i < round ? 'w-3 bg-emerald-200/70' : i === round ? 'w-6 bg-emerald-300' : 'w-3 bg-white/15'
        }`}
      />
    ))}
  </div>;
}

function LadderBoard({ goal, pickedNames, rung, round, total, seconds, timerPct, locked, hintText, onPick, showMobileAd }) {
  return <section className="space-y-3">
    <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0c0d10] px-3.5 py-2.5 text-xs">
      <RoundPips round={round} total={total} />
      <span role="timer" className={`font-pixel text-sm tabular-nums ${seconds <= 4 ? 'text-red-300' : 'text-emerald-200'}`}>
        {seconds}s
      </span>
    </div>

    <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0c0d10] md:rounded-3xl">
      <div className="h-1 w-full bg-white/10">
        <div
          className={`h-full origin-left transition-[transform] duration-100 ease-linear ${seconds <= 4 ? 'bg-red-400' : 'bg-emerald-300'}`}
          style={{ transform: `scaleX(${Math.max(0, Math.min(1, timerPct))})` }}
        />
      </div>
      <div className="p-4 sm:p-5">
        <div className="mb-4 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">
            Target · Pick {round + 1} of {total}
          </p>
          <h2 className="mt-1 font-pixel text-3xl tracking-tight text-white sm:text-4xl">{goal.label}</h2>
          <p className="mt-1 text-xs text-slate-400">{hintText}</p>
        </div>

        <div className="mb-4 grid grid-cols-5 gap-1.5" aria-label="Your picks so far">
          {Array.from({ length: total }, (_, i) => {
            const name = pickedNames[i];
            const active = i === round;
            return <div
              key={i}
              className={`truncate rounded-lg border px-1.5 py-1.5 text-center text-[10px] font-semibold ${
                name
                  ? 'border-emerald-200/30 bg-emerald-200/10 text-emerald-100'
                  : active
                    ? 'border-white/30 bg-white/[.06] text-white'
                    : 'border-white/[.07] bg-white/[.02] text-slate-500'
              }`}
              title={name || `Pick ${i + 1}`}
            >
              {name ? name.split(' ').slice(-1)[0] : `#${i + 1}`}
            </div>;
          })}
        </div>

        <div className="grid grid-cols-1 gap-2 min-[375px]:gap-2.5 sm:grid-cols-2 sm:gap-3">
          {rung.cards.map((p, i) => (
            <button
              key={p.id}
              type="button"
              disabled={locked}
              onClick={() => onPick(i)}
              className="group flex w-full cursor-pointer touch-manipulation items-center gap-3 rounded-xl border border-white/10 bg-[#12141a] p-2.5 text-left transition-colors enabled:hover:border-white/25 enabled:hover:bg-white/[.06] enabled:active:bg-emerald-200/10 disabled:cursor-default disabled:opacity-55 sm:p-3"
            >
              <PlayerAvatarImg player={p} className="size-12 shrink-0 rounded-xl border border-white/10 bg-black/50 object-cover object-top sm:size-14" />
              <div className="min-w-0 flex-1">
                <div className="font-pixel text-[8px] uppercase tracking-wider text-slate-400 sm:text-[9px]">{p.role}</div>
                <div className="mt-0.5 truncate text-sm font-black leading-tight text-white sm:text-base">{p.name}</div>
                {p.country && <div className="mt-0.5 text-[11px] text-slate-400 sm:text-xs">{p.country}</div>}
              </div>
              <span className="shrink-0 text-xs font-semibold text-emerald-200 group-hover:underline">{locked ? '' : 'Pick →'}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
    {showMobileAd && <StatGameBottomAd />}
  </section>;
}

function SoloStatLadder({ players, sound, showMobileAd, onChallenge }) {
  const [setup, setSetup] = useState(() => drawStatLadder(players, { rounds: STAT_LADDER_ROUNDS }));
  const [picks, setPicks] = useState([]);
  const { goal, rungs } = setup;
  const index = picks.length;
  const done = index >= rungs.length;
  const rung = rungs[index];
  const myTotal = picks.reduce((sum, p) => sum + p.points, 0);
  const cleared = myTotal >= goal.target;

  const { seconds, timeLeft, resetTimer } = useSoloCountdown(
    STAT_LADDER_TIMER_MS,
    !done,
    sound,
    () => submit(null),
  );

  function submit(choice) {
    if (!rung) return;
    if (sound && choice != null) playClickSound();
    const timedOut = choice == null;
    const picked = timedOut ? null : rung.cards[choice];
    const points = picked ? picked.value : 0;
    setPicks(prev => [...prev, { rung, picked, timedOut, points }]);
    resetTimer();
  }

  const canvasRef = useResultEffects(done ? (cleared ? 'win' : 'loss') : null, sound);

  function restart() {
    setSetup(drawStatLadder(players, { rounds: STAT_LADDER_ROUNDS, previousGoalId: goal.id }));
    setPicks([]);
    resetTimer();
  }

  if (done) {
    const pct = goal.target ? Math.max(0, Math.min(1, myTotal / goal.target)) : 0;
    return <section data-results className="space-y-3">
      <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 h-full w-full" />
      <div className={card}>
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">Stat Ladder · {goal.label}</p>
        <h2 role="status" className={`font-pixel text-2xl ${cleared ? 'text-emerald-200' : 'text-amber-200'}`}>
          {cleared ? 'Goal cleared!' : `Short by ${formatLadderValue(goal.target - myTotal)}`}
        </h2>
        <div className="my-4 border-y border-white/10 py-4">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Your total</span>
            <span className="font-pixel text-3xl leading-none tabular-nums text-white sm:text-4xl">
              {formatLadderValue(myTotal)}
              <span className="ml-1 font-sans text-sm font-medium text-slate-400">/ {formatLadderValue(goal.target)}</span>
            </span>
          </div>
          <div className="mt-3 h-1 overflow-hidden bg-white/10">
            <div className={`h-full origin-left ${cleared ? 'bg-emerald-300' : 'bg-amber-300'}`} style={{ transform: `scaleX(${pct})` }} />
          </div>
        </div>
        <div className="divide-y divide-white/[.07]">
          {picks.map((r, i) => (
            <div key={i} className="flex items-center gap-3 py-2 text-xs sm:text-sm">
              <span className="w-5 shrink-0 text-center font-bold tabular-nums text-slate-500">{i + 1}</span>
              {r.picked ? <PlayerAvatarImg player={r.picked} className="size-7 shrink-0 rounded-lg object-cover" /> : <span className="size-7 shrink-0 rounded-lg bg-white/5" />}
              <div className="min-w-0 flex-1 truncate font-semibold text-white">
                {r.picked ? r.picked.name : 'Time out'}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button onClick={restart} className={primaryBtn + ' flex-1'}><RotateCcw size={16} />Play again</button>
          <button onClick={onChallenge} className={secondaryBtn + ' flex-1'}><Swords size={16} />1v1 Friend</button>
          <ShareScoreButton
            title="Stat Ladder · CrickAuction"
            text={`I got ${formatLadderValue(myTotal)} / ${formatLadderValue(goal.target)} in Stat Ladder (${goal.label}) on CrickAuction!`}
            path="/mini-games/stat-ladder"
            className={secondaryBtn}
          />
        </div>
      </div>
    </section>;
  }

  return <LadderBoard
    goal={goal}
    pickedNames={picks.map(p => p.picked?.name || 'Missed')}
    rung={rung}
    round={index}
    total={rungs.length}
    seconds={seconds}
    timerPct={timeLeft / STAT_LADDER_TIMER_MS}
    locked={false}
    hintText="Final total reveals after pick 5"
    onPick={submit}
    showMobileAd={showMobileAd}
  />;
}

function LadderResults({ room, sound, send }) {
  const { seat, winner, goal, rungs, slots, totals, rematch } = room;
  const rival = 1 - seat;
  const youWon = winner === seat;
  const isDraw = winner == null;
  const canvasRef = useResultEffects(isDraw ? null : youWon ? 'win' : 'loss', sound);
  const scaleMax = Math.max(goal.target, totals[0], totals[1], 1);

  return <section data-results className="space-y-3">
    <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 h-full w-full" />
    <div role="status" className={card + ' text-center'}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">Stat Ladder · {goal.label}</p>
      <div className="mt-1.5 flex items-center justify-center gap-2">
        {!isDraw && <Trophy aria-hidden="true" className={youWon ? 'text-emerald-200' : 'text-amber-200'} size={22} />}
        <h1 className={`font-pixel text-2xl sm:text-3xl ${isDraw ? 'text-slate-100' : youWon ? 'text-emerald-200' : 'text-amber-200'}`}>
          {isDraw ? 'Draw' : youWon ? 'You win' : `${room.names[rival]} wins`}
        </h1>
      </div>
      <p className="mt-1 text-xs text-slate-400">
        {isDraw ? 'Exact tie' : `Won by ${formatLadderValue(Math.abs(totals[seat] - totals[rival]))} ${goal.unit}`}
      </p>
    </div>

    <div className="grid grid-cols-2 gap-2.5">
      {[seat, rival].map((s, idx) => {
        const won = winner === s;
        const hitGoal = totals[s] >= goal.target;
        return <div key={s} className={`rounded-2xl border bg-[#0c0d10] p-3.5 md:rounded-3xl ${won ? 'border-emerald-200/35' : 'border-white/10'}`}>
          <div className="flex items-center justify-between gap-2">
            <span className={`truncate text-xs font-semibold uppercase tracking-wider ${idx === 0 ? 'text-emerald-200' : 'text-amber-200'}`}>
              {idx === 0 ? 'You' : room.names[rival]}
            </span>
            {hitGoal && <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-emerald-200">Goal ✓</span>}
          </div>
          <div className="mt-2 font-pixel text-2xl leading-none tabular-nums text-white sm:text-3xl">{formatLadderValue(totals[s])}</div>
          <div className="mt-3 h-1 overflow-hidden bg-white/10">
            <div className={`h-full origin-left ${won ? 'bg-emerald-300' : 'bg-white/35'}`} style={{ transform: `scaleX(${Math.max(0, Math.min(1, totals[s] / scaleMax))})` }} />
          </div>
        </div>;
      })}
    </div>

    <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0c0d10] md:rounded-3xl">
      {rungs.map((r, i) => {
        const mine = slots[seat][i]?.slot != null ? r.cards[slots[seat][i].slot] : null;
        const theirs = slots[rival][i]?.slot != null ? r.cards[slots[rival][i].slot] : null;
        return <div key={i} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-t border-white/[.07] px-3 py-2.5 text-xs first:border-t-0 sm:text-sm">
          <div className="min-w-0 truncate font-semibold text-white">{mine ? mine.name : '—'}</div>
          <span className="text-[10px] font-bold text-slate-500">#{i + 1}</span>
          <div className="min-w-0 truncate text-right font-semibold text-white">{theirs ? theirs.name : '—'}</div>
        </div>;
      })}
    </div>

    <div className="flex flex-wrap gap-2">
      <button className={primaryBtn + ' flex-1'} disabled={rematch[seat] || !room.online[rival]} onClick={() => send('rematch')}>
        {!room.online[rival] ? 'Friend offline' : rematch[seat] ? 'Waiting…' : rematch[rival] ? 'Accept rematch' : 'Rematch'}
      </button>
      <Link className={secondaryBtn + ' flex-1'} to="/mini-games/stat-ladder">Solo mode</Link>
    </div>
  </section>;
}

function LadderDialog({ children }) {
  const ref = useRef(null);
  const navigate = useNavigate();
  useEffect(() => { ref.current.showModal(); }, []);
  return <dialog ref={ref} aria-label="Stat Ladder challenge" onCancel={() => navigate('/mini-games/stat-ladder')}
    className="m-auto w-[calc(100%-1.5rem)] max-w-md rounded-3xl border border-white/10 bg-[#0c0d10] p-4 text-white shadow-2xl backdrop:bg-black/75 sm:p-5 has-[section[data-results]]:max-w-xl">
    <Link to="/mini-games/stat-ladder" className="mb-2 inline-flex min-h-10 items-center gap-1 text-sm text-slate-300 hover:text-white"><ArrowLeft size={16} /> Back</Link>
    {children}
  </dialog>;
}

function BattleLadderMatch({ room, send, error, sound, showMobileAd }) {
  const { left, locked, timerPct, pick } = useBattleCountdown(room, STAT_LADDER_TIMER_MS, sound, send);
  const rival = 1 - room.seat;
  if (room.phase === 'done') return <LadderResults room={room} sound={sound} send={send} />;
  return <div className="space-y-3">
    {error && <p role="alert" className="text-sm text-amber-200">{error}</p>}
    <LadderBoard
      goal={room.goal}
      pickedNames={room.myPicks || []}
      rung={room.current}
      round={room.round}
      total={room.totalRounds}
      seconds={left}
      timerPct={timerPct}
      locked={locked || !left}
      hintText={locked ? `Locked! Waiting for ${room.names[rival]}…` : 'Final total reveals after pick 5'}
      onPick={pick}
      showMobileAd={showMobileAd}
    />
  </div>;
}

export default function StatLadderPage() {
  useDocumentTitle();
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const { user } = useAuth();
  const showAds = useDesktopAds();
  const [sound, setSound] = useState(true);
  const battle = params.get('battle');

  useEffect(() => {
    if (sound) return warmAudioWhenIdle(getGameAudioContext);
  }, [sound]);

  return <div className="relative min-h-screen text-white">
    <PageBackground showArt={false} />
    <MiniGameHeader title="Stat Ladder" rightSlot={
      <button aria-label="Stat Ladder sound" aria-pressed={sound} className="shrink-0 cursor-pointer rounded-xl p-3 hover:bg-white/10" onClick={() => setSound(!sound)}>
        {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
      </button>
    } />
    <main className="relative mx-auto flex max-w-[1560px] items-start justify-center gap-5 px-3 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] md:pt-5">
      {showAds && <DesktopAd />}
      <div className="w-full min-w-0 max-w-2xl">
        {battle ? (!user || !validCode.test(battle) ? <LadderDialog>
          <BattleSetup title="Stat Ladder" ranking={false} onEnter={(code, create) => {
            setParams({ battle: code }, { state: { create } });
          }} />
        </LadderDialog> : <BattleLobby key={user.uid + battle} uid={user.uid} game="stat-ladder" code={battle} title="Stat Ladder" create={state?.create === true} dialog={LadderDialog}>
          {props => <BattleLadderMatch {...props} sound={sound} showMobileAd={!showAds} />}
        </BattleLobby>)
          : <SoloStatGame game={SoloStatLadder} sound={sound} showMobileAd={!showAds} onChallenge={() => setParams({ battle: 'play' })} />}
      </div>
      {showAds && <DesktopAd />}
    </main>
  </div>;
}
