import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Clock, RotateCcw, Swords, Trophy, Volume2, VolumeX } from 'lucide-react';
import PageBackground from '../../../components/PageBackground.jsx';
import useDocumentTitle from '../../../hooks/useDocumentTitle.js';
import { useAuth } from '../../../contexts/AuthContext.jsx';
import MiniGameHeader from '../shared/components/MiniGameHeader.jsx';
import PlayerAvatarImg from '../shared/components/PlayerAvatarImg.jsx';
import SoloStatGame from '../shared/components/SoloStatGame.jsx';
import { useBattleCountdown, useSoloCountdown } from '../shared/hooks/useStatTimers.js';
import { useResultEffects } from '../shared/hooks/useResultEffects.js';
import BattleLobby from '../draft/BattleLobby.jsx';
import BattleSetup from '../draft/BattleSetup.jsx';
import StatGameBottomAd from '../shared/components/StatGameBottomAd.jsx';
import DesktopAd from '../shared/components/DesktopAd.jsx';
import useDesktopAds from '../shared/hooks/useDesktopAds.js';
import { PURSE, budget, autoPick, drawStatAuctionBattle, formatStatAuctionValue, STAT_AUCTION_ROUNDS, STAT_AUCTION_TIMER_MS } from './statAuction.js';
import { getGameAudioContext, playClickSound } from '../shared/utils/soundEffects.js';
import { warmAudioWhenIdle } from '../../../lib/warmAudioWhenIdle.js';

const cardBox = 'rounded-2xl border border-white/10 bg-[#0c0d10] md:rounded-3xl';
const primaryBtn = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-200 px-2 sm:px-4 text-sm font-bold text-black hover:bg-emerald-100 disabled:cursor-default disabled:opacity-50';
const secondaryBtn = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-white/10 px-2 sm:px-4 text-sm font-semibold text-white hover:bg-white/15 disabled:cursor-default disabled:opacity-50';
const validCode = /^[A-F0-9]{10}$/;

const questions = {
  r: 'Who scored the most runs?',
  f6: 'Who hit the most sixes?',
  f4: 'Who hit the most fours?',
  w: 'Who took the most wickets?',
  c50: 'Who scored the most fifties?',
  hs: 'Who has the highest individual score?',
  sr: 'Who has the highest strike rate?',
  econ: 'Who has the lowest economy rate?',
  m: 'Who played the most matches?',
};

function AuctionBoard({ round, index, remaining, limit, seconds, timerPct, onBuy, opponent, locked, showMobileAd }) {
  const urgent = seconds <= 4;
  const badge = 'inline-flex items-center gap-1 rounded-xl border px-2 py-1.5 sm:px-3';
  return <div className="space-y-2.5 sm:space-y-5">
    <div className="flex flex-wrap items-center gap-2 text-xs font-bold tabular-nums">
      <span role="timer" className={badge + (urgent ? ' border-red-500/40 bg-red-500/15 text-red-300' : ' border-white/10 bg-[#0c0d10]')}>
        <Clock size={13} /> {seconds}s
      </span>
      <span className={badge + ' border-white/10 bg-[#0c0d10]'}>Pick {index + 1}/{STAT_AUCTION_ROUNDS}</span>
      <span className={badge + ' border-white/10 bg-[#0c0d10] text-slate-300'}>Purse <strong className="text-amber-200">₹{remaining} Cr</strong></span>
      {opponent && <span className="ml-auto truncate text-slate-300">{opponent}</span>}
    </div>
    <section className="space-y-3 rounded-[1.5rem] border border-white/10 bg-[#0c0d10] p-2.5 shadow-2xl min-[375px]:p-3 sm:space-y-4 sm:rounded-[2.2rem] sm:p-6">
      <div>
        <h2 className="font-pixel text-base uppercase tracking-tight text-white sm:text-xl">
          {locked ? 'Player bought' : questions[round.stat]}
        </h2>
        {locked && showMobileAd && <p role="status" className="mt-1 text-xs text-slate-300">Waiting for your opponent…</p>}
        {!locked && seconds > 0 && <p className="mt-1 text-xs text-slate-400">Tap to buy · Max <strong className="text-emerald-200">₹{limit} Cr</strong> · Best pick earns 100 pts</p>}
      </div>
      <div className="h-0.5 bg-white/10">
        <div className={'h-full origin-left motion-safe:transition-transform ' + (urgent ? 'bg-red-400' : 'bg-emerald-200')} style={{transform: 'scaleX(' + timerPct + ')'}} />
      </div>
      {locked && !showMobileAd ? <p role="status" className="py-10 text-center text-sm text-slate-300">Waiting for your opponent…</p> :
        <div className="grid grid-cols-1 gap-2 min-[375px]:gap-2.5 sm:grid-cols-2 sm:gap-3.5">
          {round.cards.map((player, i) => {
            const over = player.price > limit;
            return <button key={player.name} type="button" disabled={locked || !seconds || over} onClick={() => onBuy(i)}
              className="group flex w-full cursor-pointer touch-manipulation items-center gap-2 rounded-xl border border-white/10 bg-[#12141a] p-2 min-[375px]:gap-3 min-[375px]:p-2.5 text-left transition-colors enabled:hover:border-white/25 enabled:hover:bg-white/[0.06] enabled:active:bg-emerald-200/10 focus-visible:outline-emerald-200 disabled:cursor-default disabled:opacity-60 sm:p-3 md:p-4">
              <PlayerAvatarImg player={player} className="size-12 shrink-0 rounded-xl border border-white/10 bg-black/50 object-cover object-top sm:size-16" />
              <span className="min-w-0 flex-1">
                <span className="block font-pixel text-[8px] uppercase tracking-wider text-slate-400 sm:text-[9px]">{player.role}</span>
                <span className="mt-0.5 block [overflow-wrap:anywhere] text-sm font-black leading-tight text-white sm:text-base">{player.name}</span>
                <span className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-400 sm:text-xs">
                  {player.team && <img src={'/logos/' + player.team + '.svg'} alt="" className="size-4" />}
                  {player.team}
                </span>
              </span>
              <span className="shrink-0 border-l border-white/10 pl-2 text-right">
                <strong className="block text-base tabular-nums text-white sm:text-lg">₹{player.price} Cr</strong>
                <span className={over ? 'text-xs text-slate-300' : 'text-xs font-semibold text-emerald-200 group-hover:underline'}>{locked || !seconds ? '' : over ? 'Over limit' : 'Buy →'}</span>
              </span>
            </button>;
          })}
        </div>}
    </section>
    {showMobileAd && <StatGameBottomAd />}
  </div>;
}

function SoloStatAuction({ players, sound, showMobileAd, onChallenge }) {
  const [draw, setDraw] = useState(() => drawStatAuctionBattle(players, { rounds: STAT_AUCTION_ROUNDS }));
  const [picks, setPicks] = useState([]);
  const index = picks.length;
  const done = index >= draw.length;
  const round = draw[index];
  const { remaining, limit } = budget(draw, picks, index);
  const totalScore = picks.reduce((sum, p, i) => sum + (draw[i]?.cards[p.slot]?.points || 0), 0);
  const maxPossible = draw.length * 100;
  const canvasRef = useResultEffects(done && totalScore > 0 && 'win', sound);
  const { deadline, seconds, timeLeft, resetTimer } = useSoloCountdown(
    STAT_AUCTION_TIMER_MS, !done && draw.length === STAT_AUCTION_ROUNDS, sound, () => {
      const slot = autoPick(round, limit);
      setPicks(prev => prev.length !== index ? prev : [...prev, { slot, automatic: true }]);
    });
  const timerPct = timeLeft / STAT_AUCTION_TIMER_MS;

  function pick(slot) {
    if (!round || Date.now() >= deadline || round.cards[slot].price > limit) return;
    if (sound) playClickSound();
    setPicks(prev => prev.length !== index ? prev : [...prev, { slot, automatic:false }]);
    resetTimer();
  }

  function restart() {
    setDraw(drawStatAuctionBattle(players, { previous: draw }));
    setPicks([]);
    resetTimer();
  }

  if (draw.length !== STAT_AUCTION_ROUNDS) return <p role="alert">Players unavailable. Please reload to try again.</p>;
  if (done) {
    const pct = Math.max(0, Math.min(1, maxPossible ? totalScore / maxPossible : 0));
    return <section className="space-y-3">
      <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 h-full w-full" />
      <div className={cardBox + ' p-4 sm:p-5'}>
        <h2 role="status" className="font-pixel text-2xl text-emerald-200">Your five buys</h2>
        <div className="my-4 border-y border-white/10 py-4">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">₹{PURSE - remaining} Cr spent</span>
            <span className="font-pixel text-4xl leading-none tabular-nums text-white">
              {totalScore}<span className="ml-1 font-sans text-sm font-medium text-slate-400">/{maxPossible}</span>
            </span>
          </div>
          <div className="mt-3 h-1 overflow-hidden bg-white/10">
            <div className="h-full origin-left bg-emerald-300" style={{ transform: `scaleX(${pct})` }} />
          </div>
        </div>
        <div className="space-y-2.5">
          {draw.map((r, i) => {
            const chosen = r.cards[picks[i].slot];
            const best = [...r.cards].sort((a, b) => b.points - a.points)[0];
            return <div key={i} className="rounded-2xl border border-white/10 bg-white/[.02] p-3">
              <div className="mb-2 flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold uppercase tracking-wider text-slate-400">R{i + 1} · {r.label}</span>
                <span className={`font-bold tabular-nums ${chosen.points === 100 ? 'text-emerald-300' : 'text-slate-300'}`}>+{chosen.points} pts</span>
              </div>
              <div className="flex items-center gap-2.5">
                <PlayerAvatarImg player={chosen} className="size-8 shrink-0 rounded-lg object-cover" />
                <div className="min-w-0 flex-1 text-xs sm:text-sm">
                  <div className="break-words font-semibold text-white">{chosen.name}{picks[i].automatic ? ' · auto' : ''}</div>
                  <div className="break-words text-[11px] text-slate-400">
                    ₹{chosen.price} Cr · {formatStatAuctionValue(r, chosen.value)}
                    {chosen.id !== best.id && <span className="block mt-0.5">Best: <span className="text-emerald-200">{best.name}</span> ({formatStatAuctionValue(r, best.value)})</span>}
                  </div>
                </div>
              </div>
            </div>;
          })}
        </div>
        <div className="mt-4 flex flex-wrap gap-2 max-[359px]:flex-col">
          <button onClick={restart} className={primaryBtn + ' flex-1'}><RotateCcw size={16} />Play again</button>
          <button onClick={onChallenge} className={secondaryBtn + ' flex-1'}><Swords size={16} />1v1 Friend</button>
        </div>
      </div>
    </section>;
  }

  return <section className="space-y-3">
    <AuctionBoard round={round} index={index} remaining={remaining} limit={limit}
      seconds={seconds} timerPct={timerPct} onBuy={pick} showMobileAd={showMobileAd} />
  </section>;
}

function StatAuctionResults({ room, sound, send }) {
  const { seat, winner, rounds, slots, roundScores, totals, rematch } = room;
  const rival = 1 - seat;
  const youWon = winner === seat;
  const isDraw = winner == null;
  const canvasRef = useResultEffects(isDraw ? null : youWon ? 'win' : 'loss', sound);

  const outcome = isDraw ? 'Draw' : youWon ? 'You win' : `${room.names[rival]} wins`;
  const outcomeColor = isDraw ? 'text-slate-100' : youWon ? 'text-emerald-200' : 'text-amber-200';
  const maxPossible = rounds.length * 100;

  return <section data-results className="space-y-3">
    <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 h-full w-full" />
    <div role="status" className={cardBox + ' p-4 text-center'}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">Stat Auction · 1v1</p>
      <div className="mt-1.5 flex items-center justify-center gap-2">
        {!isDraw && <Trophy aria-hidden="true" className={youWon ? 'text-emerald-200' : 'text-amber-200'} size={22} />}
        <h1 className={'min-w-0 [overflow-wrap:anywhere] font-pixel text-xl sm:text-3xl ' + outcomeColor}>{outcome}</h1>
      </div>
      <p className="mt-1 text-xs text-slate-400">{isDraw ? 'Exact tie' : `Won by ${Math.abs(totals[seat] - totals[rival])} pts`}</p>
    </div>

    <div className="grid grid-cols-2 gap-2.5">
      {[seat, rival].map((s, idx) => {
        const won = winner === s;
        return <div key={s} className={`rounded-2xl border bg-[#0c0d10] p-2.5 sm:p-3.5 md:rounded-3xl ${won ? 'border-emerald-200/35' : 'border-white/10'}`}>
          <div className="flex items-center justify-between gap-2">
            <span className={`truncate text-xs font-semibold uppercase tracking-wider ${idx === 0 ? 'text-emerald-200' : 'text-amber-200'}`}>
              {idx === 0 ? 'You' : room.names[rival]}
            </span>
            {won && <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-200">Win</span>}
          </div>
          <div className="mt-2 font-pixel text-3xl leading-none tabular-nums text-white">{totals[s]}</div>
          <p className="mt-1 text-xs text-amber-200">₹{PURSE - budget(rounds, slots[s], rounds.length).remaining} Cr spent</p>
          <div className="mt-3 h-1 overflow-hidden bg-white/10">
            <div className={`h-full origin-left ${won ? 'bg-emerald-300' : 'bg-white/35'}`} style={{ transform: `scaleX(${Math.max(0, Math.min(1, maxPossible ? totals[s] / maxPossible : 0))})` }} />
          </div>
        </div>;
      })}
    </div>

    <div className="space-y-2">
      {rounds.map((r, i) => {
        const myCard = r.cards[slots[seat][i].slot];
        const rivalCard = r.cards[slots[rival][i].slot];
        return <div key={i} className="rounded-2xl border border-white/10 bg-[#0c0d10] p-3">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">R{i + 1} · {r.label}</p>
          <div className="grid gap-1.5 sm:grid-cols-2 sm:gap-2">
            {[[myCard, roundScores[seat][i], 'text-emerald-200'], [rivalCard, roundScores[rival][i], 'text-amber-200']].map(([p, pts, color], col) => (
              <div key={col} className="flex min-w-0 items-center gap-2 rounded-xl bg-white/[.025] p-2 text-xs">
                <PlayerAvatarImg player={p} className="size-7 shrink-0 rounded-lg object-cover" />
                <div className="min-w-0 flex-1">
                  <div className={'text-[10px] font-bold sm:hidden ' + color}>{col === 0 ? 'You' : 'Opponent'}</div>
                  <div className="[overflow-wrap:anywhere] font-semibold text-white">{p.name}{slots[col === 0 ? seat : rival][i].automatic ? ' · auto' : ''}</div>
                  <div className="text-[11px] text-slate-400">₹{p.price} Cr · {formatStatAuctionValue(r, p.value)}</div>
                </div>
                <span className={`shrink-0 font-bold tabular-nums ${color}`}>+{pts}</span>
              </div>
            ))}
          </div>
        </div>;
      })}
    </div>

    <div className="flex flex-wrap gap-2 max-[359px]:flex-col">
      <button className={primaryBtn + ' flex-1'} disabled={rematch[seat] || !room.online[rival]} onClick={() => send('rematch')}>
        {!room.online[rival] ? 'Friend offline' : rematch[seat] ? 'Waiting…' : rematch[rival] ? 'Accept rematch' : 'Rematch'}
      </button>
      <Link className={secondaryBtn + ' flex-1'} to="/mini-games/stat-auction">Solo mode</Link>
    </div>
  </section>;
}

function StatAuctionDialog({ children }) {
  const ref = useRef(null);
  const navigate = useNavigate();
  useEffect(() => { ref.current.showModal(); }, []);
  return <dialog ref={ref} aria-label="Stat Auction challenge" onCancel={() => navigate('/mini-games/stat-auction')}
    className="m-auto max-h-[90dvh] overflow-y-auto overscroll-contain w-[calc(100%-1.5rem)] max-w-sm rounded-3xl border border-white/10 bg-[#0c0d10] p-4 text-white shadow-2xl backdrop:bg-black/75 sm:p-5 has-[section[data-results]]:max-w-2xl">
    <Link to="/mini-games/stat-auction" className="mb-2 inline-flex min-h-10 items-center gap-1 text-sm text-slate-300 hover:text-white"><ArrowLeft size={16} /> Back</Link>
    {children}
  </dialog>;
}

function StatAuctionMatch({ room, send, error, sound, showMobileAd }) {
  const rival = 1 - room.seat;
  const { left, timerPct, locked, pick } = useBattleCountdown(room, STAT_AUCTION_TIMER_MS, sound, send);
  if (room.phase === 'done') return <StatAuctionResults room={room} sound={sound} send={send} />;

  return <div className="space-y-3 py-1">
    {error && <p role="alert" className="text-sm text-amber-200">{error}</p>}
    <AuctionBoard round={room.current} index={room.round} remaining={room.remaining} limit={room.limit}
      seconds={left} timerPct={timerPct} locked={locked} showMobileAd={showMobileAd}
      opponent={room.names[rival] + ' · ' + (!room.online[rival] ? 'Offline' : room.locked[rival] ? 'Locked' : 'Picking')}
      onBuy={pick} />
  </div>;
}

export default function StatAuctionPage() {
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
    <MiniGameHeader title="Stat Auction" rightSlot={
      <button aria-label="Stat Auction sound" aria-pressed={sound} className="shrink-0 cursor-pointer rounded-xl p-3 hover:bg-white/10" onClick={() => setSound(!sound)}>
        {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
      </button>
    } />
    <main className="relative mx-auto flex max-w-[1560px] items-start justify-center gap-5 px-3 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] md:pt-5">
      {showAds && <DesktopAd />}
      <div className="w-full min-w-0 max-w-4xl">
        {battle ? (!user || !validCode.test(battle) ? <StatAuctionDialog>
          <BattleSetup title="Stat Auction" ranking={false} onEnter={(code, create) => {
            setParams({ battle: code }, { state: { create } });
          }} />
        </StatAuctionDialog> : <BattleLobby key={user.uid + battle} uid={user.uid} game="stat-auction" code={battle} title="Stat Auction" create={state?.create === true} dialog={StatAuctionDialog}>
          {props => <StatAuctionMatch {...props} sound={sound} showMobileAd={!showAds} />}
        </BattleLobby>)
          : <SoloStatGame game={SoloStatAuction} sound={sound} showMobileAd={!showAds} onChallenge={() => setParams({ battle: 'play' })} />}
      </div>
      {showAds && <DesktopAd />}
    </main>
  </div>;
}

