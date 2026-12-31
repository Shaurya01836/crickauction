import { Trophy } from 'lucide-react';

export default function BattleResultHero({
  eyebrow,
  margin,
  rivalName,
  leftValue,
  rightValue,
  leftRatio = 0,
  rightRatio = 0,
  leftMeta,
  rightMeta,
  youWon = false,
  rivalWon = false,
}) {
  const isDraw = !youWon && !rivalWon;
  const outcome = isDraw ? 'Draw' : youWon ? 'You win!' : 'You lost';
  const outcomeBadge = isDraw
    ? 'border-white/15 bg-white/5 text-slate-200'
    : youWon
      ? 'border-emerald-200/35 bg-emerald-200/10 text-emerald-200'
      : 'border-amber-200/35 bg-amber-200/10 text-amber-200';
  const rivalShort = String(rivalName || 'Rival').trim().split(/\s+/)[0];
  const hasScores = leftValue !== undefined && rightValue !== undefined;

  return (
    <div
      role="status"
      className={
        'rounded-2xl border bg-[#0c0d10] px-4 py-3.5 sm:px-5 sm:py-4 md:rounded-3xl ' +
        (youWon ? 'border-emerald-200/30' : rivalWon ? 'border-amber-200/30' : 'border-white/10')
      }
    >
      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">
        <span className="truncate">{eyebrow}</span>
        {margin && <span className="shrink-0 tabular-nums text-slate-300">{margin}</span>}
      </div>

      {hasScores ? (
        <>
          <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 font-pixel text-3xl leading-none tabular-nums text-white sm:text-4xl">
                {youWon && <Trophy aria-hidden="true" className="shrink-0 text-emerald-200" size={18} />}
                <span>{leftValue}</span>
              </div>
              <div className="mt-1 flex items-center gap-1.5 truncate text-[11px] font-semibold uppercase tracking-wider text-emerald-200">
                <span>You</span>
                {leftMeta && <span className="text-[10px] font-medium normal-case tracking-normal text-slate-400">{leftMeta}</span>}
              </div>
            </div>

            <h1 className={'whitespace-nowrap rounded-full border px-3 py-1 font-pixel text-xs sm:px-3.5 sm:text-sm ' + outcomeBadge}>
              {outcome}
            </h1>

            <div className="min-w-0 text-right">
              <div className="flex items-center justify-end gap-1.5 font-pixel text-3xl leading-none tabular-nums text-white sm:text-4xl">
                <span>{rightValue}</span>
                {rivalWon && <Trophy aria-hidden="true" className="shrink-0 text-amber-200" size={18} />}
              </div>
              <div className="mt-1 flex items-center justify-end gap-1.5 truncate text-[11px] font-semibold uppercase tracking-wider text-amber-200">
                {rightMeta && <span className="text-[10px] font-medium normal-case tracking-normal text-slate-400">{rightMeta}</span>}
                <span>{rivalShort}</span>
              </div>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-1.5">
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className={'ml-auto h-full origin-right rounded-full ' + (youWon ? 'bg-emerald-300' : 'bg-white/30')}
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, leftRatio))})` }}
              />
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className={'h-full origin-left rounded-full ' + (rivalWon ? 'bg-amber-300' : 'bg-white/30')}
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, rightRatio))})` }}
              />
            </div>
          </div>
        </>
      ) : (
        <h1 className={'mt-2 text-center font-pixel text-2xl sm:text-3xl ' + (isDraw ? 'text-slate-100' : youWon ? 'text-emerald-200' : 'text-amber-200')}>
          {outcome}
        </h1>
      )}
    </div>
  );
}

