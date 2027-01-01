import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Flame, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react';
import PageBackground from '../../../components/PageBackground.jsx';
import useDocumentTitle from '../../../hooks/useDocumentTitle.js';
import { useAuth } from '../../../contexts/AuthContext.jsx';
import MiniGameHeader from '../shared/components/MiniGameHeader.jsx';
import PlayerAvatarImg from '../shared/components/PlayerAvatarImg.jsx';
import StreakGame from '../shared/components/StreakGame.jsx';
import { useBattleCountdown } from '../shared/hooks/useStatTimers.js';
import { useResultEffects } from '../shared/hooks/useResultEffects.js';
import BattleLobby from '../draft/BattleLobby.jsx';
import BattleDialog from '../draft/BattleDialog.jsx';
import BattleSetup from '../draft/BattleSetup.jsx';
import BattleResultHero from '../draft/BattleResultHero.jsx';
import {
  createStatDuelQuestion,
  STAT_DUEL_TIMER_MS,
} from './statDuel.js';
import { REVEAL_MS } from '../shared/utils/advanceTimer.js';
import { getGameAudioContext, playClickSound, playCorrectSound, playWrongSound } from '../shared/utils/soundEffects.js';
import { readStorageJson, writeStorageJson } from '../shared/utils/storage.js';
import { warmAudioWhenIdle } from '../../../lib/warmAudioWhenIdle.js';
import StatGameBottomAd from '../shared/components/StatGameBottomAd.jsx';
import DesktopAd from '../shared/components/DesktopAd.jsx';
import useDesktopAds from '../shared/hooks/useDesktopAds.js';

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
  return <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[.03] px-4 py-3">
    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">{q.label}</p>
    <div className="font-pixel text-3xl leading-none tabular-nums text-white sm:text-4xl">
      {formatted}
    </div>
  </div>;
}

function PlayerHeader({ q, round, total }) {
  return <div className="flex items-center gap-3.5 rounded-2xl border border-white/[.07] bg-white/[.02] px-3.5 py-3 sm:gap-4 sm:px-4">
    <PlayerAvatarImg player={q} className="size-16 shrink-0 rounded-2xl border border-white/20 object-cover shadow-lg sm:size-20" />
    <div className="min-w-0 flex-1">
      <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">
        Round {round + 1} of {total}
      </span>
      <h2 className="mt-0.5 truncate font-pixel text-xl text-white sm:text-2xl">{q.name}</h2>
      <p className="mt-0.5 truncate text-xs text-slate-400">{[q.role, q.country].filter(Boolean).join(' · ')}</p>
    </div>
  </div>;
}

function EndlessDuelView({ game, sound, showMobileAd }) {
  const { question: q, streak, timeLeft, revealed, feedback, gameOver, isNewBest, saving, saveFailed, saveStatus, leaderboardUrl, stats, submitGuess, restart } = game;
  const best = stats?.bestStreak || 0;
  const timerActive = Boolean(q && !revealed && !gameOver);
  const [picked, setPicked] = useState(null);
  const activePicked = revealed ? picked : null;

  const isCorrect = feedback?.type === 'correct';
  const isWrong = feedback?.type === 'wrong';

  useEffect(() => {
    if (isWrong) navigator?.vibrate?.([40, 40, 60]);
  }, [isWrong]);

  if (!q) return null;

  function pick(side) {
    if (sound) playClickSound();
    setPicked(side);
    submitGuess(side);
  }

  function btnClass(side) {
    const base = 'inline-flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl border text-base font-bold transition-transform active:translate-y-px disabled:cursor-default disabled:opacity-50';
    return side === 'under'
      ? `${base} border-amber-300/30 bg-amber-300/10 text-amber-100 shadow-[inset_0_-3px_rgba(251,191,36,0.22)] hover:bg-amber-300/15`
      : `${base} border-transparent bg-emerald-200 text-black shadow-[inset_0_-3px_#34d399] hover:bg-emerald-100`;
  }

  return <section className="space-y-3">
    <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0c0d10] px-3 py-2 text-xs">
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200/25 bg-emerald-200/10 px-2.5 py-1 font-semibold tabular-nums text-emerald-200">
          <Flame size={13} /> {streak}
        </span>
        <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[.03] px-2.5 py-1 font-semibold tabular-nums text-slate-300">
          <Trophy size={12} className="text-amber-300" /> Best: {best}
        </span>
      </div>
      <button type="button" onClick={restart} className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/10 bg-white/[.04] px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:bg-white/10 hover:text-white">
        <RotateCcw size={12} /> Restart
      </button>
    </div>

    <div className={`overflow-hidden rounded-2xl border bg-[#0c0d10] md:rounded-3xl ${isWrong ? 'mg-shake border-red-500/70' : 'border-white/10'}`}>
      <div className="h-1 w-full bg-white/10">
        {timerActive ? (
          <div
            key={`${q.id}-${q.stat}-${streak}`}
            className="h-full w-full origin-left bg-emerald-300"
            style={{ animation: 'mg-timer-shrink 12s linear forwards' }}
          />
        ) : (
          <div className={`h-full w-full ${isWrong ? 'bg-red-400' : isCorrect ? 'bg-emerald-300' : 'bg-white/20'}`} />
        )}
      </div>
      <div className="p-4 sm:p-5">
        <div className="flex items-center gap-3.5 rounded-2xl border border-white/[.07] bg-white/[.02] px-3.5 py-3 sm:gap-4 sm:px-4">
          <PlayerAvatarImg key={q.id} player={q} className="size-16 shrink-0 rounded-2xl border border-white/20 object-cover shadow-lg sm:size-20" />
          <div className="min-w-0 flex-1">
            <span className={`text-[10px] font-semibold uppercase tracking-[0.18em] ${isWrong ? 'text-red-400' : 'text-slate-400'}`}>
              {isWrong ? (activePicked === null ? "Time's up · Game Over" : 'Wrong · Game Over') : `Streak ${streak + 1} · ${timeLeft}s`}
            </span>
            <h2 className="mt-0.5 truncate font-pixel text-xl text-white sm:text-2xl">{q.name}</h2>
            <p className="mt-0.5 truncate text-xs text-slate-400">{[q.role, q.country].filter(Boolean).join(' · ')}</p>
          </div>
        </div>

        <PromptHero q={q} />

        <div className="mt-3.5 grid grid-cols-2 gap-2.5">
          <button type="button" disabled={revealed || gameOver} onClick={() => pick('under')} className={btnClass('under')}>
            <ArrowDown size={18} className="text-amber-300" /> Under
          </button>
          <button type="button" disabled={revealed || gameOver} onClick={() => pick('over')} className={btnClass('over')}>
            <ArrowUp size={18} /> Over
          </button>
        </div>

        {gameOver && leaderboardUrl && (saving || saveFailed || isNewBest || saveStatus === 'expired' || saveStatus === 'conflict') && (
          <p role="status" className="mt-3 text-center text-xs text-slate-300">
            {saving ? 'Saving best…'
              : saveStatus === 'expired' ? 'Session expired — score not saved'
              : saveStatus === 'conflict' ? 'Check leaderboard for saved best'
              : saveFailed ? 'Pending sync — tap Restart to retry'
              : 'Saved · New best!'}
          </p>
        )}
      </div>
    </div>
    {showMobileAd && <StatGameBottomAd />}
  </section>;
}

function GuestStatDuel({ players, sound, showMobileAd, onChallenge }) {
  const [question, setQuestion] = useState(() => createStatDuelQuestion(players, []));
  const [streak, setStreak] = useState(0);
  const [best, setBest] = useState(() => readStorageJson('stat-duel-guest-best', 0));
  const [timeLeft, setTimeLeft] = useState(12);
  const [revealed, setRevealed] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [gameOver, setGameOver] = useState(false);
  const recentRef = useRef(question ? [question.id] : []);
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  useEffect(() => {
    if (!question || revealed || gameOver) return undefined;
    const id = setTimeout(() => {
      if (timeLeft <= 1) {
        setTimeLeft(0);
        setRevealed(true);
        setGameOver(true);
        setFeedback({ type: 'wrong' });
        if (sound) playWrongSound();
      } else {
        setTimeLeft(t => t - 1);
      }
    }, 1000);
    return () => clearTimeout(id);
  }, [question, revealed, gameOver, timeLeft, sound]);

  function restart() {
    clearTimeout(timerRef.current);
    const q = createStatDuelQuestion(players, []);
    recentRef.current = q ? [q.id] : [];
    setQuestion(q);
    setStreak(0);
    setTimeLeft(12);
    setRevealed(false);
    setFeedback(null);
    setGameOver(false);
  }

  function submitGuess(guess) {
    if (!question || revealed || gameOver) return;
    setRevealed(true);
    if (guess === question.answer) {
      const next = streak + 1;
      setStreak(next);
      setFeedback({ type: 'correct' });
      if (sound) playCorrectSound();
      if (next > best) {
        setBest(next);
        writeStorageJson('stat-duel-guest-best', next);
      }
      const nextRecent = [...recentRef.current.slice(-14), question.id];
      recentRef.current = nextRecent;
      const nextQ = createStatDuelQuestion(players, nextRecent, Math.random, next);
      timerRef.current = setTimeout(() => {
        setQuestion(nextQ);
        setRevealed(false);
        setFeedback(null);
        setTimeLeft(12);
      }, REVEAL_MS['stat-duel']);
    } else {
      setGameOver(true);
      setFeedback({ type: 'wrong' });
      if (sound) playWrongSound();
    }
  }

  return <EndlessDuelView
    sound={sound}
    showMobileAd={showMobileAd}
    onChallenge={onChallenge}
    game={{
      question, streak, timeLeft, revealed, feedback, gameOver,
      isNewBest: false, saving: false, saveFailed: false, saveStatus: 'idle',
      leaderboardUrl: null, stats: { bestStreak: best },
      submitGuess, restart,
    }}
  />;
}

function DuelResults({ room, sound, send }) {
  const { seat, winner, questions, roundScores, totals, rematch } = room;
  const rival = 1 - seat;
  const youWon = winner === seat;
  const rivalWon = winner === rival;
  const isDraw = winner == null;
  const canvasRef = useResultEffects(isDraw ? null : youWon ? 'win' : 'loss', sound);
  const maxPossible = questions.length * 100;

  return <section data-results className="space-y-3">
    <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 h-full w-full" />
    <BattleResultHero
      eyebrow="Stat Duel · 1v1"
      margin={isDraw ? 'Exact tie' : `Won by ${Math.abs(totals[seat] - totals[rival])} pts`}
      rivalName={room.names[rival]}
      leftValue={totals[seat]}
      rightValue={totals[rival]}
      leftRatio={maxPossible ? totals[seat] / maxPossible : 0}
      rightRatio={maxPossible ? totals[rival] / maxPossible : 0}
      youWon={youWon}
      rivalWon={rivalWon}
    />

    <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0c0d10] md:rounded-3xl">
      {questions.map((q, i) => <div key={q.id} className="flex items-center gap-2.5 border-t border-white/[.07] px-3 py-2 text-xs first:border-t-0 sm:text-sm">
        <PlayerAvatarImg player={q} className="size-7 shrink-0 rounded-lg object-cover" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold text-white">{q.name}</div>
        </div>
        <span className="w-10 text-right font-semibold tabular-nums text-emerald-200">+{roundScores[seat][i]}</span>
        <span className="w-10 text-right font-semibold tabular-nums text-amber-200">+{roundScores[rival][i]}</span>
      </div>)}
    </div>

    <div className="flex flex-wrap gap-2">
      <button className={primaryBtn + ' flex-1'} disabled={rematch[seat] || !room.online[rival]} onClick={() => send('rematch')}>
        {!room.online[rival] ? 'Friend offline' : rematch[seat] ? 'Waiting…' : rematch[rival] ? 'Accept rematch' : 'Rematch'}
      </button>
      <Link className={secondaryBtn + ' flex-1'} to="/mini-games/stat-duel">Ranked mode</Link>
    </div>
  </section>;
}

const DuelDialog = props => <BattleDialog {...props} label="Stat Duel challenge" />;

function DuelMatch({ room, send, error, sound, showMobileAd }) {
  const q = room.current;
  const rival = 1 - room.seat;
  const { left, timerPct, locked, pick } = useBattleCountdown(room, STAT_DUEL_TIMER_MS, sound, send);
  if (room.phase === 'done') return <DuelResults room={room} sound={sound} send={send} />;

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
      {locked ? <p className="mt-3.5 min-h-14 rounded-xl border border-emerald-200/20 bg-emerald-200/[.06] py-3 text-center text-sm font-medium text-emerald-200">Answer locked! Waiting for {room.names[rival]}…</p>
        : <div className="mt-3.5 grid grid-cols-2 gap-2.5">
          <button type="button" disabled={!left} onClick={() => pick('under')} className="inline-flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-amber-300/30 bg-amber-300/10 text-base font-bold text-amber-100 shadow-[inset_0_-3px_rgba(251,191,36,0.22)] transition-transform hover:bg-amber-300/15 active:translate-y-px">
            <ArrowDown size={18} className="text-amber-300" /> Under
          </button>
          <button type="button" disabled={!left} onClick={() => pick('over')} className="inline-flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-emerald-200 text-base font-bold text-black shadow-[inset_0_-3px_#34d399] transition-transform hover:bg-emerald-100 active:translate-y-px">
            <ArrowUp size={18} /> Over
          </button>
        </div>}
      </div>
    </div>
    {showMobileAd && <StatGameBottomAd />}
  </div>;
}

const DuelOptionsContext = createContext({ sound: true, setSound: () => {}, showAds: false });

function DuelShell({ sound, setSound, showAds, children }) {
  return <div className="relative min-h-screen text-white">
    <PageBackground showArt={false} />
    <MiniGameHeader title="Stat Duel" rightSlot={
      <button aria-label="Stat Duel sound" aria-pressed={sound} className="shrink-0 cursor-pointer rounded-xl p-3 hover:bg-white/10" onClick={() => setSound(!sound)}>
        {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
      </button>
    } />
    <main className="relative mx-auto flex max-w-[1560px] items-start justify-center gap-5 px-3 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] md:pt-5">
      {showAds && <DesktopAd side="left" />}
      <div className="w-full min-w-0 max-w-2xl">{children}</div>
      {showAds && <DesktopAd side="right" />}
    </main>
  </div>;
}

function OnlineDuelSlot({ game }) {
  const { sound, setSound, showAds } = useContext(DuelOptionsContext);
  return <DuelShell sound={sound} setSound={setSound} showAds={showAds}>
    <EndlessDuelView game={game} sound={sound} showMobileAd={!showAds} />
  </DuelShell>;
}

function GuestDuelSlot({ players }) {
  const { sound, setSound, showAds } = useContext(DuelOptionsContext);
  return <DuelShell sound={sound} setSound={setSound} showAds={showAds}>
    <GuestStatDuel players={players} sound={sound} showMobileAd={!showAds} />
  </DuelShell>;
}

export default function StatDuelPage() {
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

  if (!battle) {
    return <DuelOptionsContext.Provider value={{ sound, setSound, showAds }}>
      <StreakGame id="stat-duel" title="Stat Duel" Page={OnlineDuelSlot} Practice={GuestDuelSlot} />
    </DuelOptionsContext.Provider>;
  }

  return <DuelShell sound={sound} setSound={setSound} showAds={showAds}>
    {!user || !validCode.test(battle) ? <DuelDialog>
      <BattleSetup title="Stat Duel" ranking={false} onEnter={(code, create) => {
        setParams({ battle: code }, { state: { create } });
      }} />
    </DuelDialog> : <BattleLobby key={user.uid + battle} uid={user.uid} game="stat-duel" code={battle} title="Stat Duel" create={state?.create === true} dialog={DuelDialog}>
      {props => <DuelMatch {...props} sound={sound} showMobileAd={!showAds} />}
    </BattleLobby>}
  </DuelShell>;
}
