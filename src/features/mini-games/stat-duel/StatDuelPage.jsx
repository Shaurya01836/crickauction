import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowUp, Check, RotateCcw, Swords, Trophy, Volume2, VolumeX, X } from 'lucide-react';
import PageBackground from '../../../components/PageBackground.jsx';
import useDocumentTitle from '../../../hooks/useDocumentTitle.js';
import { useAuth } from '../../../contexts/AuthContext.jsx';
import MiniGameHeader from '../shared/components/MiniGameHeader.jsx';
import PlayerAvatarImg from '../shared/components/PlayerAvatarImg.jsx';
import { useMiniGamesData } from '../shared/hooks/useMiniGamesData.js';
import BattleLobby from '../draft/BattleLobby.jsx';
import BattleSetup from '../draft/BattleSetup.jsx';
import {
  drawStatDuel,
  formatStatQuestion,
  formatStatValue,
  scoreOverUnder,
  STAT_DUEL_ROUNDS,
  STAT_DUEL_TIMER_MS,
} from './statDuel.js';
import {
  getGameAudioContext,
  playClickSound,
  playDefeatSound,
  playIntenseTickSound,
  playVictoryFanfare,
  triggerRibbonCelebration,
} from '../shared/utils/soundEffects.js';
import { warmAudioWhenIdle } from '../../../lib/warmAudioWhenIdle.js';
import { AuctionRoomAd, DEFAULT_AUCTION_ROOM_MOBILE_SLOT, DEFAULT_SIDEBAR_ACTIVITY_SLOT } from '../../../components/AdSlot.jsx';
import { TEAMS } from '../../../data/teams.js';

const teamColors = Object.fromEntries(TEAMS.map(t => [t.id, t.color]));

function useDesktopAds() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1280px) and (pointer: fine)');
    const update = () => setVisible(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return visible;
}

function DesktopAd() {
  return <aside aria-label="Advertisement" className="mt-14 hidden w-[300px] shrink-0 xl:block">
    <AuctionRoomAd slot={import.meta.env.VITE_ADSENSE_SIDEBAR_ACTIVITY_SLOT || DEFAULT_SIDEBAR_ACTIVITY_SLOT} />
  </aside>;
}

const card = 'rounded-2xl border border-white/10 bg-[#0c0d10] p-4 sm:p-5 md:rounded-3xl';
const primaryBtn = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-200 px-4 text-sm font-bold text-black hover:bg-emerald-100 disabled:cursor-default disabled:opacity-50';
const secondaryBtn = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-white/10 px-4 text-sm font-semibold text-white hover:bg-white/15 disabled:cursor-default disabled:opacity-50';
const validCode = /^[A-F0-9]{10}$/;

function RoundPips({ round, total }) {
  return <div className="flex items-center gap-1.5" aria-label={`Round ${round + 1} of ${total}`}>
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

function PromptHero({ q }) {
  const displayTarget = q.decimals ? Number(q.target.toFixed(q.decimals === 2 ? 1 : 0)) : q.target;
  const formatted = q.stat === 'r' ? displayTarget.toLocaleString('en-IN') : displayTarget;
  return <div className="mt-4 rounded-2xl border border-white/10 bg-white/[.03] px-4 py-4 text-center">
    <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">{q.label}</p>
    <div className="mt-1 font-pixel text-4xl leading-none tabular-nums text-white sm:text-5xl">
      {formatted}
    </div>
    <p className="mt-1.5 text-xs text-slate-400">{formatStatQuestion(q)}</p>
  </div>;
}

function PlayerHeader({ q, round, total }) {
  const accent = teamColors[q.team] || '#334155';
  return <div
    className="flex items-center gap-3.5 rounded-2xl border border-white/[.07] px-3.5 py-3 sm:gap-4 sm:px-4"
    style={{ backgroundImage: `linear-gradient(120deg, ${accent}28 0%, transparent 65%)` }}
  >
    <div className="relative shrink-0">
      <PlayerAvatarImg player={q} className="size-16 rounded-2xl border border-white/20 object-cover shadow-lg sm:size-20" />
      {teamColors[q.team] && (
        <img src={`/logos/${q.team}.svg`} alt="" className="absolute -bottom-1 -right-1 size-6 rounded-full bg-white p-0.5 shadow-md sm:size-7" />
      )}
    </div>
    <div className="min-w-0 flex-1">
      <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">
        Round {round + 1} of {total}
      </span>
      <h2 className="mt-0.5 truncate font-pixel text-xl text-white sm:text-2xl">{q.name}</h2>
      <p className="mt-0.5 truncate text-xs text-slate-400">{[q.role, q.country, q.team].filter(Boolean).join(' · ')}</p>
    </div>
  </div>;
}

function SoloStatDuel({ players, sound, showMobileAd, onChallenge }) {
  const [questions, setQuestions] = useState(() => drawStatDuel(players, { rounds: STAT_DUEL_ROUNDS }));
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState([]);
  const [timeLeft, setTimeLeft] = useState(STAT_DUEL_TIMER_MS);
  const deadlineRef = useRef(Date.now() + STAT_DUEL_TIMER_MS);
  const lastSecRef = useRef(Math.ceil(STAT_DUEL_TIMER_MS / 1000));
  const canvasRef = useRef(null);
  const submitRef = useRef(null);

  const done = index >= questions.length;
  const q = questions[index];
  const totalScore = results.reduce((sum, r) => sum + r.points, 0);
  const maxPossible = questions.length * 100;
  const seconds = Math.max(0, Math.ceil(timeLeft / 1000));

  useEffect(() => {
    if (done || !q) return;
    const id = setInterval(() => {
      const left = Math.max(0, deadlineRef.current - Date.now());
      setTimeLeft(left);
      const sec = Math.ceil(left / 1000);
      if (sec !== lastSecRef.current) {
        lastSecRef.current = sec;
        if (sound && sec > 0) playIntenseTickSound(sec, STAT_DUEL_TIMER_MS / 1000);
      }
      if (left <= 0) {
        clearInterval(id);
        submitRef.current?.(null);
      }
    }, 100);
    return () => clearInterval(id);
  }, [done, q?.id, sound]);

  useEffect(() => {
    if (!done || !totalScore) return;
    if (sound) playVictoryFanfare();
    triggerRibbonCelebration(canvasRef.current);
  }, [done, totalScore, sound]);

  function startRoundTimer() {
    deadlineRef.current = Date.now() + STAT_DUEL_TIMER_MS;
    lastSecRef.current = Math.ceil(STAT_DUEL_TIMER_MS / 1000);
    setTimeLeft(STAT_DUEL_TIMER_MS);
  }

  function restart() {
    setQuestions(drawStatDuel(players, { rounds: STAT_DUEL_ROUNDS }));
    setIndex(0);
    setResults([]);
    startRoundTimer();
  }

  function submit(guess) {
    if (!q) return;
    if (sound && guess !== null) playClickSound();
    const left = Math.max(0, deadlineRef.current - Date.now());
    const points = scoreOverUnder(guess, q.answer, left, STAT_DUEL_TIMER_MS);
    const correct = guess === q.answer;
    setResults(prev => [...prev, { q, guess, points, correct, timedOut: guess === null }]);
    setIndex(i => i + 1);
    startRoundTimer();
  }
  submitRef.current = submit;

  if (done) {
    const pct = Math.max(0, Math.min(1, maxPossible ? totalScore / maxPossible : 0));
    const rightCount = results.filter(r => r.correct).length;
    return <section className="space-y-3">
      <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 h-full w-full" />
      <div className={card}>
        <h2 role="status" className="font-pixel text-2xl text-emerald-200">Match finished</h2>
        <div className="my-4 border-y border-white/10 py-4">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              {rightCount}/{questions.length} correct
            </span>
            <span className="font-pixel text-4xl leading-none tabular-nums text-white">
              {totalScore}<span className="ml-1 font-sans text-sm font-medium text-slate-400">/{maxPossible}</span>
            </span>
          </div>
          <div className="mt-3 h-1 overflow-hidden bg-white/10">
            <div className="h-full origin-left bg-emerald-300" style={{ transform: `scaleX(${pct})` }} />
          </div>
        </div>
        <div className="divide-y divide-white/[.07]">
          {results.map((r, i) => <div key={r.q.id} className="flex items-center gap-3 py-2 text-xs sm:text-sm">
            <span className="w-5 shrink-0 text-center font-bold tabular-nums text-slate-500">{i + 1}</span>
            <PlayerAvatarImg player={r.q} className="size-7 shrink-0 rounded-lg object-cover" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold text-white">{r.q.name}</div>
              <div className="truncate text-[11px] text-slate-400">
                {r.q.label}: <span className="text-slate-200">{formatStatValue(r.q)}</span> ({r.q.answer.toUpperCase()}) · You: {r.timedOut ? 'Time out' : r.guess.toUpperCase()}
              </div>
            </div>
            <span className="shrink-0">
              {r.correct ? <Check size={15} className="text-emerald-300" aria-label="Correct" /> : <X size={15} className="text-amber-300" aria-label="Wrong" />}
            </span>
            <span className={`w-10 shrink-0 text-right font-bold tabular-nums ${r.correct ? 'text-emerald-300' : 'text-slate-400'}`}>
              +{r.points}
            </span>
          </div>)}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button onClick={restart} className={primaryBtn + ' flex-1'}><RotateCcw size={16} />Play again</button>
          <button onClick={onChallenge} className={secondaryBtn + ' flex-1'}><Swords size={16} />1v1 Friend</button>
        </div>
      </div>
    </section>;
  }

  const timerPct = Math.max(0, Math.min(1, timeLeft / STAT_DUEL_TIMER_MS));

  return <section className="space-y-3">
    <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0c0d10] px-3.5 py-2.5 text-xs">
      <RoundPips round={index} total={questions.length} />
      <span role="timer" className={`font-pixel text-sm tabular-nums ${seconds <= 4 ? 'text-red-300' : 'text-emerald-200'}`}>
        {seconds}s
      </span>
    </div>

    <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0c0d10] md:rounded-3xl">
      <div className="h-1 w-full bg-white/10">
        <div
          className={`h-full origin-left transition-[transform] duration-100 ease-linear ${seconds <= 4 ? 'bg-red-400' : 'bg-emerald-300'}`}
          style={{ transform: `scaleX(${timerPct})` }}
        />
      </div>
      <div className="p-4 sm:p-5">
      <PlayerHeader q={q} round={index} total={questions.length} />
      <PromptHero q={q} />

      <div className="mt-3.5 grid grid-cols-2 gap-2.5">
        <button type="button" onClick={() => submit('under')} className="inline-flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-amber-300/30 bg-amber-300/10 text-base font-bold text-amber-100 shadow-[inset_0_-3px_rgba(251,191,36,0.22)] transition-transform hover:bg-amber-300/15 active:translate-y-px">
          <ArrowDown size={18} className="text-amber-300" /> Under
        </button>
        <button type="button" onClick={() => submit('over')} className="inline-flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-emerald-200 text-base font-bold text-black shadow-[inset_0_-3px_#34d399] transition-transform hover:bg-emerald-100 active:translate-y-px">
          <ArrowUp size={18} /> Over
        </button>
      </div>
      </div>
    </div>
    {showMobileAd && (
      <aside aria-label="Advertisement" className="mt-4 w-full overflow-hidden">
        <AuctionRoomAd slot={import.meta.env.VITE_ADSENSE_AUCTION_MOBILE_SLOT || DEFAULT_AUCTION_ROOM_MOBILE_SLOT} />
      </aside>
    )}
  </section>;
}

function DuelResults({ room, sound, send }) {
  const { seat, winner, questions, roundScores, totals, rematch } = room;
  const rival = 1 - seat;
  const youWon = winner === seat;
  const isDraw = winner == null;
  const canvasRef = useRef(null);

  useEffect(() => {
    if (isDraw) return;
    if (youWon) {
      if (sound) playVictoryFanfare();
      triggerRibbonCelebration(canvasRef.current);
    } else if (sound) {
      playDefeatSound();
    }
  }, [room.match, isDraw, youWon, sound]);

  const outcome = isDraw ? 'Draw' : youWon ? 'You win' : `${room.names[rival]} wins`;
  const outcomeColor = isDraw ? 'text-slate-100' : youWon ? 'text-emerald-200' : 'text-amber-200';
  const maxPossible = questions.length * 100;

  return <section data-results className="space-y-3">
    <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 h-full w-full" />
    <div role="status" className={card + ' text-center'}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">Stat Duel · 1v1</p>
      <div className="mt-1.5 flex items-center justify-center gap-2">
        {!isDraw && <Trophy aria-hidden="true" className={youWon ? 'text-emerald-200' : 'text-amber-200'} size={22} />}
        <h1 className={'font-pixel text-2xl sm:text-3xl ' + outcomeColor}>{outcome}</h1>
      </div>
      <p className="mt-1 text-xs text-slate-400">{isDraw ? 'Exact tie' : `Won by ${Math.abs(totals[seat] - totals[rival])} pts`}</p>
    </div>

    <div className="grid grid-cols-2 gap-2.5">
      {[seat, rival].map((s, idx) => {
        const won = winner === s;
        return <div key={s} className={`rounded-2xl border bg-[#0c0d10] p-3.5 md:rounded-3xl ${won ? 'border-emerald-200/35' : 'border-white/10'}`}>
          <div className="flex items-center justify-between gap-2">
            <span className={`truncate text-xs font-semibold uppercase tracking-wider ${idx === 0 ? 'text-emerald-200' : 'text-amber-200'}`}>
              {idx === 0 ? 'You' : room.names[rival]}
            </span>
            {won && <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-200">Win</span>}
          </div>
          <div className="mt-2 font-pixel text-3xl leading-none tabular-nums text-white">{totals[s]}</div>
          <div className="mt-3 h-1 overflow-hidden bg-white/10">
            <div className={`h-full origin-left ${won ? 'bg-emerald-300' : 'bg-white/35'}`} style={{ transform: `scaleX(${Math.max(0, Math.min(1, maxPossible ? totals[s] / maxPossible : 0))})` }} />
          </div>
        </div>;
      })}
    </div>

    <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0c0d10] md:rounded-3xl">
      {questions.map((q, i) => <div key={q.id} className="flex items-center gap-2.5 border-t border-white/[.07] px-3 py-2 text-xs first:border-t-0 sm:text-sm">
        <PlayerAvatarImg player={q} className="size-7 shrink-0 rounded-lg object-cover" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold text-white">{q.name}</div>
          <div className="truncate text-[11px] text-slate-400">{q.label}: <span className="text-slate-200">{formatStatValue(q)}</span> ({q.answer.toUpperCase()})</div>
        </div>
        <span className="w-10 text-right font-semibold tabular-nums text-emerald-200">+{roundScores[seat][i]}</span>
        <span className="w-10 text-right font-semibold tabular-nums text-amber-200">+{roundScores[rival][i]}</span>
      </div>)}
    </div>

    <div className="flex flex-wrap gap-2">
      <button className={primaryBtn + ' flex-1'} disabled={rematch[seat] || !room.online[rival]} onClick={() => send('rematch')}>
        {!room.online[rival] ? 'Friend offline' : rematch[seat] ? 'Waiting…' : rematch[rival] ? 'Accept rematch' : 'Rematch'}
      </button>
      <Link className={secondaryBtn + ' flex-1'} to="/mini-games/stat-duel">Solo mode</Link>
    </div>
  </section>;
}

function DuelDialog({ children }) {
  const ref = useRef(null);
  const navigate = useNavigate();
  useEffect(() => { ref.current.showModal(); }, []);
  return <dialog ref={ref} aria-label="Stat Duel challenge" onCancel={() => navigate('/mini-games/stat-duel')}
    className="m-auto w-[calc(100%-1.5rem)] max-w-sm rounded-3xl border border-white/10 bg-[#0c0d10] p-4 text-white shadow-2xl backdrop:bg-black/75 sm:p-5 has-[section[data-results]]:max-w-2xl">
    <Link to="/mini-games/stat-duel" className="mb-2 inline-flex min-h-10 items-center gap-1 text-sm text-slate-300 hover:text-white"><ArrowLeft size={16} /> Back</Link>
    {children}
  </dialog>;
}

function DuelMatch({ room, send, error, sound }) {
  const q = room.current;
  const rival = 1 - room.seat;
  const [now, setNow] = useState(Date.now);
  const lastSecRef = useRef(null);

  useEffect(() => {
    const id = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (room.phase !== 'playing' || room.locked[room.seat]) return;
      const sec = Math.max(0, Math.ceil((room.deadline - current) / 1000));
      if (sec !== lastSecRef.current) {
        lastSecRef.current = sec;
        if (sound && sec > 0) playIntenseTickSound(sec, STAT_DUEL_TIMER_MS / 1000);
      }
    }, 200);
    return () => clearInterval(id);
  }, [room.phase, room.round, room.deadline, room.seat, room.locked, sound]);

  if (room.phase === 'done') return <DuelResults room={room} sound={sound} send={send} />;
  const leftMs = Math.max(0, room.deadline - now);
  const left = Math.ceil(leftMs / 1000);
  const timerPct = Math.max(0, Math.min(1, leftMs / STAT_DUEL_TIMER_MS));
  const locked = room.locked[room.seat];

  return <div className="space-y-3 py-1">
    {error && <p role="alert" className="text-sm text-amber-200">{error}</p>}
    <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0c0d10] px-3 py-2 text-xs">
      <RoundPips round={room.round} total={room.totalRounds} />
      <span className="truncate text-slate-300">{room.names[rival]} · {!room.online[rival] ? 'Offline' : room.locked[rival] ? 'Locked' : 'Thinking'}</span>
      <span role="timer" className={`font-pixel text-sm tabular-nums ${left <= 4 ? 'text-red-300' : 'text-emerald-200'}`}>{left}s</span>
    </div>
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0c0d10] md:rounded-3xl">
      <div className="h-1 w-full bg-white/10">
        <div
          className={`h-full origin-left transition-[transform] duration-200 ease-linear ${left <= 4 ? 'bg-red-400' : 'bg-emerald-300'}`}
          style={{ transform: `scaleX(${timerPct})` }}
        />
      </div>
      <div className="p-4 sm:p-5">
      <PlayerHeader q={q} round={room.round} total={room.totalRounds} />
      <PromptHero q={q} />
      {locked ? <p className="mt-3.5 rounded-xl border border-emerald-200/20 bg-emerald-200/[.06] py-3 text-center text-sm font-medium text-emerald-200">Answer locked! Waiting for {room.names[rival]}…</p>
        : <div className="mt-3.5 grid grid-cols-2 gap-2.5">
          <button type="button" onClick={() => { if (sound) playClickSound(); send('pick', 'under'); }} className="inline-flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-amber-300/30 bg-amber-300/10 text-base font-bold text-amber-100 shadow-[inset_0_-3px_rgba(251,191,36,0.22)] transition-transform hover:bg-amber-300/15 active:translate-y-px">
            <ArrowDown size={18} className="text-amber-300" /> Under
          </button>
          <button type="button" onClick={() => { if (sound) playClickSound(); send('pick', 'over'); }} className="inline-flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-emerald-200 text-base font-bold text-black shadow-[inset_0_-3px_#34d399] transition-transform hover:bg-emerald-100 active:translate-y-px">
            <ArrowUp size={18} /> Over
          </button>
        </div>}
      </div>
    </div>
  </div>;
}

export default function StatDuelPage() {
  useDocumentTitle();
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const { user } = useAuth();
  const miniData = useMiniGamesData();
  const showAds = useDesktopAds();
  const [sound, setSound] = useState(true);
  const battle = params.get('battle');

  useEffect(() => {
    if (sound) return warmAudioWhenIdle(getGameAudioContext);
  }, [sound]);

  return <div className="relative min-h-screen text-white">
    <PageBackground showArt={false} />
    <MiniGameHeader title="Stat Duel" rightSlot={
      <button aria-label="Stat Duel sound" aria-pressed={sound} className="shrink-0 cursor-pointer rounded-xl p-3 hover:bg-white/10" onClick={() => setSound(!sound)}>
        {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
      </button>
    } />
    <main className="relative mx-auto flex max-w-[1560px] items-start justify-center gap-5 px-3 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] md:pt-5">
      {showAds && <DesktopAd />}
      <div className="w-full min-w-0 max-w-2xl">
      {battle ? (!user || !validCode.test(battle) ? <DuelDialog>
        <BattleSetup title="Stat Duel" ranking={false} onEnter={(code, create) => {
          setParams({ battle: code }, { state: { create } });
        }} />
      </DuelDialog> : <BattleLobby key={user.uid + battle} uid={user.uid} game="stat-duel" code={battle} title="Stat Duel" create={state?.create === true} dialog={DuelDialog}>
        {props => <DuelMatch {...props} sound={sound} />}
      </BattleLobby>)
        : miniData.status === 'loading' ? <p className="py-12 text-center text-sm text-slate-400">Loading players…</p>
        : <SoloStatDuel players={miniData.players} sound={sound} showMobileAd={!showAds} onChallenge={() => setParams({ battle: 'play' })} />}
      </div>
      {showAds && <DesktopAd />}
    </main>
  </div>;
}
