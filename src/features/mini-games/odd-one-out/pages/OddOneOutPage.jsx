import { useEffect, useRef, useState } from 'react';
import { Check, Clock, Download, Flame, RotateCcw, Trophy } from 'lucide-react';
import PageBackground from '../../../../components/PageBackground.jsx';
import { AuctionMobileBannerAd, AuctionRoomAd, DEFAULT_AUCTION_ROOM_SLOT, DEFAULT_SIDEBAR_ACTIVITY_SLOT } from '../../../../components/AdSlot.jsx';
import useDocumentTitle from '../../../../hooks/useDocumentTitle.js';
import MiniGameHeader from '../../shared/components/MiniGameHeader.jsx';
import { MiniGameError, MiniGameLoading } from '../../shared/components/GameStatusStates.jsx';
import PlayerAvatarImg from '../../shared/components/PlayerAvatarImg.jsx';
import { useMiniGamesData } from '../../shared/hooks/useMiniGamesData.js';
import { downloadMiniGameScoreCard } from '../../shared/utils/shareScoreCard.js';
import { useOddOneOut } from '../hooks/useOddOneOut.js';

export default function OddOneOutPage() {
  useDocumentTitle();

  const { status, players, error } = useMiniGamesData();
  const game = useOddOneOut(players);
  const [saved, setSaved] = useState(false);
  const savedTimerRef = useRef(null);

  useEffect(() => () => clearTimeout(savedTimerRef.current), []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (_) {}
  }, []);

  const revealed = game.selectedId !== null || game.gameOver;

  const handleDownloadCard = async () => {
    await downloadMiniGameScoreCard(
      {
        gameTitle: 'Odd One Out',
        categoryLabel: game.question ? `Never Played For ${game.question.team}` : '',
        scoreLabel: 'Score',
        scoreValue: game.streak,
        statusLabel: game.timeLeft <= 0 ? "Time's Up" : 'Game Over',
        oddOneOut: game.question
          ? {
              team: game.question.team,
              options: game.question.options,
              oddPlayerId: game.question.oddPlayerId,
              selectedId: game.selectedId,
            }
          : null,
      },
      `crickauction-odd-one-out-streak-${game.streak}.png`
    );
    setSaved(true);
    clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="relative min-h-screen bg-transparent text-white">
      <PageBackground showArt={false} />
      <MiniGameHeader title="Odd One Out" rankedGame="odd-one-out" />

      <main className="relative z-10 mx-auto max-w-[1560px] px-3 py-3 sm:px-6 sm:py-7 xl:grid xl:grid-cols-[300px_minmax(0,1fr)_300px] xl:items-start xl:gap-6">
        <aside className="hidden xl:block sticky top-20 min-h-[280px] rounded-2xl border border-white/10 bg-[#0c0d10] p-2">
          <AuctionRoomAd slot={import.meta.env.VITE_ADSENSE_SIDEBAR_ACTIVITY_SLOT || DEFAULT_SIDEBAR_ACTIVITY_SLOT} />
        </aside>

        <div className="mx-auto w-full max-w-4xl min-w-0 space-y-2.5 sm:space-y-5">
          {status === 'loading' && <MiniGameLoading />}
          {status === 'error' && <MiniGameError message={error} />}
          {status === 'ready' && game.question && (
            <>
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

              <section className="rounded-[1.5rem] border border-white/10 bg-[#0c0d10] p-3 shadow-2xl sm:rounded-[2.2rem] sm:p-6 space-y-3 sm:space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h1 className="font-pixel text-base uppercase tracking-tight text-white sm:text-xl">
                      Who Never Played For <span className="text-rose-400">{game.question.team}</span>?
                    </h1>
                    <p className="mt-1 text-xs text-slate-400">3 played for {game.question.team}, 1 didn&apos;t — tap the odd one out</p>
                  </div>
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

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3.5">
                  {game.question.options.map((p) => {
                    const isOdd = p.id === game.question.oddPlayerId;
                    const isPicked = p.id === game.selectedId;
                    let cardCls = 'border-white/10 bg-[#12141a] hover:border-white/25 hover:bg-white/[0.06]';
                    if (revealed) {
                      if (isOdd) cardCls = 'border-emerald-400/60 bg-emerald-500/15';
                      else if (isPicked) cardCls = 'border-red-400/60 bg-red-500/15';
                      else cardCls = 'border-white/10 bg-[#12141a] opacity-65';
                    }

                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={revealed}
                        onClick={() => game.submitPick(p.id)}
                        className={`flex w-full cursor-pointer touch-manipulation items-center gap-3 rounded-xl border p-3 text-left transition-all sm:p-4 disabled:cursor-default ${cardCls}`}
                      >
                        <PlayerAvatarImg
                          player={p}
                          className="h-12 w-12 shrink-0 rounded-xl border border-white/10 bg-black/50 object-cover object-top sm:h-16 sm:w-16"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="font-pixel text-[8px] uppercase tracking-wider text-slate-400 sm:text-[9px]">
                            {p.role}{p.country ? ` · ${p.country}` : ''}
                          </div>
                          <div className="mt-0.5 truncate text-sm font-black text-white sm:text-base">{p.name}</div>
                          <div className="mt-0.5 text-[11px] text-slate-400">
                            {revealed ? (p.teams || []).join(' · ') : `${p.m} IPL matches`}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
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

