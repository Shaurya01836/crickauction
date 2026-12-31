import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Clock, Flame, RotateCcw, Trophy } from 'lucide-react';
import PageBackground from '../../../../components/PageBackground.jsx';
import { AD_SLOTS } from '../../../../lib/adSlots.js';
import { AuctionRoomAd } from '../../../../components/AdSlot.jsx';
import useDocumentTitle from '../../../../hooks/useDocumentTitle.js';
import StatGameBottomAd from '../../shared/components/StatGameBottomAd.jsx';
import MiniGameHeader from '../../shared/components/MiniGameHeader.jsx';
import StreakGame from '../../shared/components/StreakGame.jsx';
import { HOL_CATEGORIES, HOL_CATEGORY_BY_ID, getPlayerStatValue } from '../engine/statCategories.js';
import { useHigherOrLower } from '../hooks/useHigherOrLower.js';
import ComparisonPlayerCard from '../components/ComparisonPlayerCard.jsx';

export default function HigherOrLowerPage() {
  useDocumentTitle();

  return <StreakGame id="higher-or-lower" title="Higher or Lower" Page={Play} Practice={Practice} />;
}

function Practice({ players }) {
  const game = useHigherOrLower(players);
  return <Play game={game} />;
}

function Play({ game }) {
  useEffect(() => {
    if (game.busy) return;
    const onKeyDown = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;

      const key = e.key.toLowerCase();
      if (!game.revealed && !game.gameOver && game.question) {
        if (e.key === 'ArrowUp' || key === 'h') {
          e.preventDefault();
          game.submitGuess('higher');
          return;
        }
        if (e.key === 'ArrowDown' || key === 'l') {
          e.preventDefault();
          game.submitGuess('lower');
          return;
        }
      }
      if (key === 'r' || (game.gameOver && e.key === 'Enter')) {
        e.preventDefault();
        game.restart();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [game]);

  const statMeta = game.question ? HOL_CATEGORY_BY_ID.get(game.question.statKey) : null;
  const leftVal = game.question ? getPlayerStatValue(game.question.left, game.question.statKey) : null;
  const rightVal = game.question ? getPlayerStatValue(game.question.right, game.question.statKey) : null;

  return (
    <div className="relative min-h-screen bg-transparent text-white">
      <PageBackground showArt={false} />
      <MiniGameHeader title="Higher or Lower" />

      <main className="relative z-10 mx-auto max-w-[1560px] px-3 py-3 sm:px-6 sm:py-7 xl:grid xl:grid-cols-[300px_minmax(0,1fr)_300px] xl:items-start xl:gap-6">
        <aside className="hidden xl:block sticky top-20 min-h-[280px] rounded-2xl border border-white/10 bg-[#0c0d10] p-2">
          <AuctionRoomAd slot={AD_SLOTS.desktopLeft} />
        </aside>

        <div className="mx-auto w-full max-w-4xl min-w-0 space-y-2.5 sm:space-y-5">

            {/* Top Controls Bar (AuctionRoom-style) */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2 text-xs tabular-nums">
                <span
                  className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 font-bold ${
                    game.timeLeft <= 3 && !game.gameOver
                      ? 'border-red-500/40 bg-red-500/15 text-red-300 animate-pulse'
                      : 'border-white/10 bg-[#0c0d10] text-white'
                  }`}
                >
                  <Clock size={13} /> {game.timeLeft}s
                </span>
                <span className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#0c0d10] px-3 py-1.5 font-bold text-white">
                  <Flame size={13} className="text-amber-300" /> {game.streak}
                </span>
                <span className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#0c0d10] px-3 py-1.5 text-slate-300">
                  <Trophy size={13} /> Best: {game.stats?.bestStreak || 0}
                </span>
              </div>
              <button
                type="button"
                disabled={game.busy}
                onClick={game.restart}
                className="inline-flex cursor-pointer touch-manipulation items-center gap-1.5 rounded-xl border border-white/10 bg-[#0c0d10] px-3 py-1.5 font-pixel text-[9px] uppercase tracking-wider text-slate-200 hover:bg-white/10"
              >
                <RotateCcw size={13} /> Restart
              </button>
            </div>

            <section className="relative overflow-hidden rounded-[1.5rem] border border-white/10 bg-[#0c0d10] p-3 shadow-2xl sm:rounded-[2.2rem] sm:p-6 space-y-2.5 sm:space-y-4">
              {!game.gameOver && game.question && (
                <div aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-white/10">
                  <div
                    key={`${game.category}-${game.question.left?.id}-${game.question.right?.id}-${game.question.statKey}`}
                    className={`h-full origin-left ${game.timeLeft <= 3 ? 'bg-red-400' : 'bg-emerald-300'}`}
                    style={{
                      animation: 'mg-timer-shrink 10s linear forwards',
                      animationPlayState: game.revealed ? 'paused' : 'running',
                    }}
                  />
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h1 className="font-pixel text-base uppercase tracking-tight text-white sm:text-xl">
                    Higher or Lower
                  </h1>
                  <p className="mt-1 text-xs text-slate-400">
                    {game.gameOver
                      ? (game.saving ? 'Saving best…'
                        : game.saveStatus === 'expired' ? 'Session expired — score not saved'
                        : game.saveStatus === 'conflict' ? 'Check leaderboard for saved best'
                        : game.saveFailed ? 'Pending sync — tap Restart to retry'
                        : game.isNewBest ? 'Saved · New best!'
                        : game.timeLeft <= 0 ? "Time's up!" : 'Game over')
                      : 'Unlimited IPL Stat Streak'}
                  </p>
                </div>
                {game.gameOver && game.leaderboardUrl && (
                  <Link
                    to={game.leaderboardUrl}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-300/30 bg-amber-300/10 px-2.5 py-1.5 font-pixel text-[9px] uppercase tracking-wider text-amber-200 hover:bg-amber-300/20"
                  >
                    <Trophy size={11} /> Ranks
                  </Link>
                )}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
                {HOL_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    disabled={game.busy}
                    onClick={() => game.setCategory(cat.id)}
                    className={`shrink-0 cursor-pointer touch-manipulation rounded-lg px-3 py-1.5 font-pixel text-[9px] uppercase tracking-wider transition-all ${
                      game.category === cat.id
                        ? 'bg-white text-black'
                        : 'border border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              {game.question && statMeta && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
                  <ComparisonPlayerCard
                    player={game.question.left}
                    statLabel={statMeta.label}
                    formattedValue={leftVal !== null ? statMeta.format(leftVal) : '—'}
                    isHidden={false}
                  />
                  <ComparisonPlayerCard
                    player={game.question.right}
                    statLabel={statMeta.label}
                    formattedValue={rightVal !== null ? statMeta.format(rightVal) : '—'}
                    isHidden={!game.revealed}
                    disabled={game.busy || game.revealed || game.gameOver}
                    onGuess={game.submitGuess}
                    highlight={game.feedback?.type || null}
                  />
                </div>
              )}
            </section>

            <StatGameBottomAd className="pt-1 sm:pt-2 xl:hidden" />
        </div>

        <aside className="hidden xl:block sticky top-20 min-h-[280px] rounded-2xl border border-white/10 bg-[#0c0d10] p-2">
          <AuctionRoomAd slot={AD_SLOTS.desktopRight} />
        </aside>
      </main>
    </div>
  );
}
