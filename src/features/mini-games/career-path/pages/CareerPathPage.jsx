import { useState } from 'react';
import { ArrowRight, Flame, RotateCcw, Search, Trophy } from 'lucide-react';
import PageBackground from '../../../../components/PageBackground.jsx';
import { AD_SLOTS } from '../../../../lib/adSlots.js';
import { AuctionRoomAd } from '../../../../components/AdSlot.jsx';
import useDocumentTitle from '../../../../hooks/useDocumentTitle.js';
import StatGameBottomAd from '../../shared/components/StatGameBottomAd.jsx';
import MiniGameHeader from '../../shared/components/MiniGameHeader.jsx';
import StreakGame from '../../shared/components/StreakGame.jsx';
import PlayerAvatarImg from '../../shared/components/PlayerAvatarImg.jsx';
import PlayerSearchDialog from '../../cricket-grid/components/PlayerSearchDialog.jsx';
import { CAREER_PATH_MAX_TRIES } from '../engine/careerPathEngine.js';
import { useCareerPath } from '../hooks/useCareerPath.js';

export default function CareerPathPage() {
  useDocumentTitle();

  return <StreakGame id="career-path" title="Career Path" Page={Play} Practice={Practice} />;
}

function Practice({ players }) {
  const game = useCareerPath(players);
  return <Play game={game} />;
}

function Play({ game }) {
  const [searchOpen, setSearchOpen] = useState(false);

  return (
    <div className="relative min-h-screen bg-transparent text-white">
      <PageBackground showArt={false} />
      <MiniGameHeader title="Career Path" />

      <main className="relative z-10 mx-auto max-w-[1560px] px-3 py-3 sm:px-6 sm:py-7 xl:grid xl:grid-cols-[300px_minmax(0,1fr)_300px] xl:items-start xl:gap-6">
        <aside className="hidden xl:block sticky top-20 min-h-[280px] rounded-2xl border border-white/10 bg-[#0c0d10] p-2">
          <AuctionRoomAd slot={AD_SLOTS.desktopLeft} />
        </aside>

        <div className="mx-auto w-full max-w-4xl min-w-0 space-y-2.5 sm:space-y-5">
          {game.target && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2 text-xs tabular-nums">
                  <span className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#0c0d10] px-3 py-1.5 font-bold text-white">
                    Tries: {game.guesses.length}/{CAREER_PATH_MAX_TRIES}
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
                  onClick={game.nextRound}
                  className="inline-flex cursor-pointer touch-manipulation items-center gap-1.5 rounded-xl border border-white/10 bg-[#0c0d10] px-3 py-1.5 font-pixel text-[9px] uppercase tracking-wider text-slate-200 hover:bg-white/10"
                >
                  <RotateCcw size={13} /> Skip / New
                </button>
              </div>

              <section className="rounded-[1.5rem] border border-white/10 bg-[#0c0d10] p-2.5 shadow-2xl sm:rounded-[2.2rem] sm:p-6 space-y-2.5 sm:space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h1 className="font-pixel text-sm uppercase tracking-tight text-white sm:text-xl">Career Path</h1>
                    <p className="mt-0.5 text-[11px] text-slate-400 sm:mt-1 sm:text-xs">
                      {game.gameOver
                        ? (game.saving ? 'Saving best…'
                          : game.saveStatus === 'expired' ? 'Session expired — score not saved'
                          : game.saveStatus === 'conflict' ? 'Check leaderboard for saved best'
                          : game.saveFailed ? 'Pending sync — tap Restart to retry'
                          : game.isNewBest ? 'Saved · New best!'
                          : 'Name the cricketer from their IPL journey')
                        : 'Name the cricketer from their IPL journey'}
                    </p>
                  </div>
                  {!game.isFinished ? (
                    <button
                      type="button"
                      disabled={game.busy}
                      onClick={() => setSearchOpen(true)}
                      className="inline-flex cursor-pointer touch-manipulation items-center gap-1.5 rounded-xl bg-sky-400 px-3 py-2 font-pixel text-[8.5px] uppercase tracking-wider text-black hover:bg-sky-300 sm:px-4 sm:py-2.5 sm:text-[9px]"
                    >
                      <Search size={12} /> Guess Player
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={game.busy}
                      onClick={game.nextRound}
                      className="inline-flex cursor-pointer touch-manipulation items-center gap-1.5 rounded-xl bg-white px-3 py-2 font-pixel text-[8.5px] uppercase tracking-wider text-black hover:bg-slate-200 sm:px-4 sm:py-2.5 sm:text-[9px]"
                    >
                      Next Player <ArrowRight size={12} />
                    </button>
                  )}
                </div>

                {/* Franchise Sequence */}
                <div className="rounded-xl border border-white/10 bg-[#12141a] p-2.5 sm:rounded-2xl sm:p-4 space-y-1.5 sm:space-y-2.5">
                  <div className="font-pixel text-[8px] uppercase tracking-wider text-slate-400 sm:text-[9px]">IPL Franchises Played For</div>
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    {(game.target.path || game.target.teams || []).map((team, idx, arr) => (
                      <span key={`${team}-${idx}`} className="inline-flex items-center gap-1.5 sm:gap-2">
                        <span className="rounded-lg border border-sky-400/30 bg-sky-500/10 px-2.5 py-1 font-pixel text-[10px] uppercase tracking-wider text-sky-200 sm:rounded-xl sm:px-3.5 sm:py-2 sm:text-xs">
                          {team}
                        </span>
                        {idx < arr.length - 1 && (
                          <ArrowRight size={12} className="shrink-0 text-slate-500" aria-hidden="true" />
                        )}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Progressive Clues */}
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3 sm:gap-2.5">
                  {game.clues.map((clue, idx) => {
                    const unlocked = idx < game.revealedCluesCount;
                    return (
                      <div
                        key={clue.label}
                        className={`rounded-xl border p-2 sm:p-3 ${
                          unlocked ? 'border-white/15 bg-[#12141a]' : 'border-white/5 bg-white/[0.02] opacity-60'
                        }`}
                      >
                        <div className="font-pixel text-[7.5px] uppercase tracking-wider text-slate-400 sm:text-[8px]">{clue.label}</div>
                        {!unlocked ? (
                          <div className="mt-0.5 text-xs font-bold text-white sm:mt-1 sm:text-sm">
                            {`Unlocks after try #${idx}`}
                          </div>
                        ) : clue.label === 'Name Hint' ? (
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                            {clue.value.split(' ').map((word, wIdx) => (
                              <div key={wIdx} className="inline-flex items-center gap-0.5 sm:gap-1">
                                {[...word].map((ch, cIdx) => {
                                  const revealed = ch !== '_';
                                  return (
                                    <span
                                      key={cIdx}
                                      className={`grid h-5 w-4 place-items-center rounded border text-[10px] font-black uppercase sm:h-6 sm:w-5 sm:text-xs ${
                                        revealed
                                          ? 'border-sky-400/50 bg-sky-500/15 text-sky-200'
                                          : 'border-white/15 bg-white/[0.04] text-transparent'
                                      }`}
                                    >
                                      {revealed ? ch : '\u00A0'}
                                    </span>
                                  );
                                })}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="mt-0.5 text-xs font-bold text-white sm:mt-1 sm:text-sm">
                            {clue.value}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {game.isFinished && (
                  <div
                    role="status"
                    className={`flex items-center gap-3 rounded-2xl border p-3 ${
                      game.won
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100'
                        : 'border-red-500/40 bg-red-500/10 text-red-100'
                    }`}
                  >
                    <PlayerAvatarImg player={game.target} className="h-12 w-12 shrink-0 rounded-xl bg-black/60 object-cover object-top" />
                    <div className="min-w-0">
                      <div className="font-pixel text-[9px] uppercase tracking-wider opacity-80">
                        {game.won ? 'Correct!' : 'Out of tries! Answer:'}
                      </div>
                      <div className="truncate text-base font-black text-white">{game.target.name}</div>
                    </div>
                  </div>
                )}

                {game.guesses.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {game.guesses.map((g) => (
                      <span
                        key={g.id}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                          g.id === game.target.id
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                            : 'border-red-500/30 bg-red-500/10 text-red-200'
                        }`}
                      >
                        {g.name}
                      </span>
                    ))}
                  </div>
                )}
              </section>

              <StatGameBottomAd className="pt-1 sm:pt-2 xl:hidden" />
            </>
          )}
        </div>

        <aside className="hidden xl:block sticky top-20 min-h-[280px] rounded-2xl border border-white/10 bg-[#0c0d10] p-2">
          <AuctionRoomAd slot={AD_SLOTS.desktopRight} />
        </aside>
      </main>

      <PlayerSearchDialog
        open={searchOpen && !game.isFinished}
        title="Guess the Cricketer"
        players={game.pool}
        usedPlayerIds={game.usedPlayerIds}
        onSelect={(p) => {
          game.submitGuess(p);
          setSearchOpen(false);
        }}
        onClose={() => setSearchOpen(false)}
      />
    </div>
  );
}

