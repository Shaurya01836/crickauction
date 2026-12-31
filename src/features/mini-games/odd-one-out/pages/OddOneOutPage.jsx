import { Link } from 'react-router-dom';
import { Clock, Flame, RotateCcw, Trophy } from 'lucide-react';
import PageBackground from '../../../../components/PageBackground.jsx';
import { AD_SLOTS } from '../../../../lib/adSlots.js';
import { AuctionRoomAd } from '../../../../components/AdSlot.jsx';
import useDocumentTitle from '../../../../hooks/useDocumentTitle.js';
import StatGameBottomAd from '../../shared/components/StatGameBottomAd.jsx';
import MiniGameHeader from '../../shared/components/MiniGameHeader.jsx';
import StreakGame from '../../shared/components/StreakGame.jsx';
import PlayerAvatarImg from '../../shared/components/PlayerAvatarImg.jsx';
import { useOddOneOut } from '../hooks/useOddOneOut.js';

export default function OddOneOutPage() {
  useDocumentTitle();

  return <StreakGame id="odd-one-out" title="Odd One Out" Page={Play} Practice={Practice} />;
}

function Practice({ players }) {
  const game = useOddOneOut(players);
  return <Play game={game} />;
}

function Play({ game }) {
  const revealed = game.selectedId !== null || game.gameOver;

  return (
    <div className="relative min-h-screen bg-transparent text-white">
      <PageBackground showArt={false} />
      <MiniGameHeader title="Odd One Out" />

      <main className="relative z-10 mx-auto max-w-[1560px] px-3 py-3 sm:px-6 sm:py-7 xl:grid xl:grid-cols-[300px_minmax(0,1fr)_300px] xl:items-start xl:gap-6">
        <aside className="hidden xl:block sticky top-20 min-h-[280px] rounded-2xl border border-white/10 bg-[#0c0d10] p-2">
          <AuctionRoomAd slot={AD_SLOTS.desktopLeft} />
        </aside>

        <div className="mx-auto w-full max-w-4xl min-w-0 space-y-2 sm:space-y-5">
          {game.question && (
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
                  disabled={game.busy}
                  onClick={game.restart}
                  className="inline-flex cursor-pointer touch-manipulation items-center gap-1.5 rounded-xl border border-white/10 bg-[#0c0d10] px-3 py-1.5 font-pixel text-[9px] uppercase tracking-wider text-slate-200 hover:bg-white/10"
                >
                  <RotateCcw size={13} /> Restart
                </button>
              </div>

              <section className="relative overflow-hidden rounded-[1.5rem] border border-white/10 bg-[#0c0d10] p-2.5 shadow-2xl sm:rounded-[2.2rem] sm:p-6 space-y-2 sm:space-y-4">
                {!game.gameOver && game.question && (
                  <div aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-white/10">
                    <div
                      key={`${game.question.team}-${game.question.options.map(p => p.id).join('-')}`}
                      className={`h-full origin-left ${game.timeLeft <= 3 ? 'bg-red-400' : 'bg-emerald-300'}`}
                      style={{
                        animation: 'mg-timer-shrink 10s linear forwards',
                        animationPlayState: revealed ? 'paused' : 'running',
                      }}
                    />
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h1 className="font-pixel text-base uppercase tracking-tight text-white sm:text-xl">
                      Who Never Played For <span className="text-rose-400">{game.question.team}</span>?
                    </h1>
                    <p className={`mt-1 text-xs text-slate-400 ${game.gameOver ? '' : 'max-sm:sr-only'}`}>
                      {game.gameOver
                        ? (game.saving ? 'Saving best…'
                          : game.saveStatus === 'expired' ? 'Session expired — score not saved'
                          : game.saveStatus === 'conflict' ? 'Check leaderboard for saved best'
                          : game.saveFailed ? 'Pending sync — tap Restart to retry'
                          : game.isNewBest ? 'Saved · New best!'
                          : game.timeLeft <= 0 ? "Time's up!" : 'Game over')
                        : `3 played for ${game.question.team}, 1 didn't`}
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

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-3.5">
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
                        disabled={revealed || game.busy}
                        onClick={() => game.submitPick(p.id)}
                        className={`flex w-full cursor-pointer touch-manipulation items-center gap-2.5 rounded-xl border p-2 text-left transition-all sm:gap-3 sm:p-4 disabled:cursor-default ${cardCls}`}
                      >
                        <PlayerAvatarImg
                          player={p}
                          className="h-11 w-11 shrink-0 rounded-xl border border-white/10 bg-black/50 object-cover object-top sm:h-16 sm:w-16"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="font-pixel text-[8px] uppercase tracking-wider text-slate-400 sm:text-[9px]">
                            {p.role}{p.country ? ` · ${p.country}` : ''}
                          </div>
                          <div className="truncate text-sm font-black leading-tight text-white sm:mt-0.5 sm:text-base">{p.name}</div>
                          <div className="text-[11px] leading-tight text-slate-400 sm:mt-0.5">
                            {revealed ? (p.teams || []).join(' · ') : `${p.m} IPL matches`}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              <StatGameBottomAd className="pt-1 sm:pt-2 xl:hidden" />
            </>
          )}
        </div>

        <aside className="hidden xl:block sticky top-20 min-h-[280px] rounded-2xl border border-white/10 bg-[#0c0d10] p-2">
          <AuctionRoomAd slot={AD_SLOTS.desktopRight} />
        </aside>
      </main>
    </div>
  );
}

