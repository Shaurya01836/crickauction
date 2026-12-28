import { useEffect, useRef, useState } from 'react';
import { Check, Clock, Download, Flame, RotateCcw, Trophy } from 'lucide-react';
import PageBackground from '../../../../components/PageBackground.jsx';
import { AuctionMobileBannerAd, AuctionRoomAd, DEFAULT_AUCTION_ROOM_SLOT, DEFAULT_SIDEBAR_ACTIVITY_SLOT } from '../../../../components/AdSlot.jsx';
import useDocumentTitle from '../../../../hooks/useDocumentTitle.js';
import MiniGameHeader from '../../shared/components/MiniGameHeader.jsx';
import { MiniGameError, MiniGameLoading } from '../../shared/components/GameStatusStates.jsx';
import { useMiniGamesData } from '../../shared/hooks/useMiniGamesData.js';
import { HOL_CATEGORIES, HOL_CATEGORY_BY_ID, getPlayerStatValue } from '../engine/statCategories.js';
import { useHigherOrLower } from '../hooks/useHigherOrLower.js';
import ComparisonPlayerCard from '../components/ComparisonPlayerCard.jsx';
import { downloadMiniGameScoreCard } from '../../shared/utils/shareScoreCard.js';

export default function HigherOrLowerPage() {
  useDocumentTitle();

  const { status, meta, players, error } = useMiniGamesData();
  const game = useHigherOrLower(players);

  const [saved, setSaved] = useState(false);
  const savedTimerRef = useRef(null);

  useEffect(() => () => clearTimeout(savedTimerRef.current), []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (_) {}
  }, []);

  useEffect(() => {
    if (status !== 'ready') return;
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
  }, [status, game.revealed, game.gameOver, game.question, game.submitGuess, game.restart]);

  const statMeta = game.question ? HOL_CATEGORY_BY_ID.get(game.question.statKey) : null;
  const leftVal = game.question ? getPlayerStatValue(game.question.left, game.question.statKey) : null;
  const rightVal = game.question ? getPlayerStatValue(game.question.right, game.question.statKey) : null;

  const handleDownloadCard = async () => {
    const categoryLabel = HOL_CATEGORY_BY_ID.get(game.category)?.label || 'Mixed Mode';
    await downloadMiniGameScoreCard(
      {
        gameTitle: 'Higher or Lower',
        categoryLabel,
        scoreLabel: 'Score',
        scoreValue: game.streak,
        statusLabel: game.timeLeft <= 0 ? "Time's Up" : 'Game Over',
        matchup: game.question && statMeta ? {
          left: game.question.left,
          right: game.question.right,
          statLabel: statMeta.label,
          leftValue: leftVal !== null ? statMeta.format(leftVal) : '—',
          rightValue: rightVal !== null ? statMeta.format(rightVal) : '—',
        } : null,
      },
      `crickauction-higher-lower-streak-${game.streak}.png`
    );
    setSaved(true);
    clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="relative min-h-screen bg-transparent text-white">
      <PageBackground showArt={false} />
      <MiniGameHeader title="Higher or Lower" rankedGame="higher-or-lower" />

      <main className="relative z-10 mx-auto max-w-[1560px] px-3 py-3 sm:px-6 sm:py-7 xl:grid xl:grid-cols-[300px_minmax(0,1fr)_300px] xl:items-start xl:gap-6">
        <aside className="hidden xl:block sticky top-20 min-h-[280px] rounded-2xl border border-white/10 bg-[#0c0d10] p-2">
          <AuctionRoomAd slot={import.meta.env.VITE_ADSENSE_SIDEBAR_ACTIVITY_SLOT || DEFAULT_SIDEBAR_ACTIVITY_SLOT} />
        </aside>

        <div className="mx-auto w-full max-w-4xl min-w-0 space-y-2.5 sm:space-y-5">
        {status === 'loading' && <MiniGameLoading />}
        {status === 'error' && <MiniGameError message={error} />}
        {status === 'ready' && (
          <>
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
                onClick={game.restart}
                className="inline-flex cursor-pointer touch-manipulation items-center gap-1.5 rounded-xl border border-white/10 bg-[#0c0d10] px-3 py-1.5 font-pixel text-[9px] uppercase tracking-wider text-slate-200 hover:bg-white/10"
              >
                <RotateCcw size={13} /> Restart
              </button>
            </div>

            <section className="rounded-[1.5rem] border border-white/10 bg-[#0c0d10] p-3 shadow-2xl sm:rounded-[2.2rem] sm:p-6 space-y-2.5 sm:space-y-4">
              <div>
                <h1 className="font-pixel text-base uppercase tracking-tight text-white sm:text-xl">
                  Higher or Lower
                </h1>
                <p className="mt-1 text-xs text-slate-400">Unlimited IPL Stat Streak</p>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
                {HOL_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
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

              {game.feedback && (
                <div
                  role="status"
                  className={`flex flex-wrap items-center justify-between gap-2 sm:gap-3 rounded-xl border px-3 py-2 text-xs font-semibold ${
                    game.feedback.type === 'correct'
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                      : 'border-red-500/30 bg-red-500/10 text-red-200'
                  }`}
                >
                  <span>{game.feedback.text}</span>
                  {game.gameOver && (
                    <button
                      type="button"
                      onClick={handleDownloadCard}
                      className={`inline-flex shrink-0 cursor-pointer touch-manipulation items-center gap-1.5 rounded-lg border px-3 py-1.5 font-pixel text-[9px] uppercase tracking-wider transition-colors ${
                        saved
                          ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                          : 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                      }`}
                    >
                      {saved ? <Check size={12} /> : <Download size={12} />} {saved ? 'Saved!' : 'Download'}
                    </button>
                  )}
                </div>
              )}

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
                    disabled={game.revealed || game.gameOver}
                    onGuess={game.submitGuess}
                    highlight={game.feedback?.type || null}
                  />
                </div>
              )}
            </section>

            <div className="pt-1 sm:hidden">
              <AuctionMobileBannerAd />
            </div>
            <div className="hidden pt-2 sm:block xl:hidden">
              <AuctionRoomAd slot={import.meta.env.VITE_ADSENSE_AUCTION_ROOM_SLOT || DEFAULT_AUCTION_ROOM_SLOT} />
            </div>
          </>
        )}
        </div>

        <aside className="hidden xl:block sticky top-20 min-h-[280px] rounded-2xl border border-white/10 bg-[#0c0d10] p-2">
          <AuctionRoomAd slot={import.meta.env.VITE_ADSENSE_SIDEBAR_ACTIVITY_SLOT || DEFAULT_SIDEBAR_ACTIVITY_SLOT} />
        </aside>
      </main>
    </div>
  );
}
