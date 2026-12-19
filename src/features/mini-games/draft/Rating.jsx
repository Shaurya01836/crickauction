export default function Rating({rating, defaultOpen = false}) {
  return <details open={defaultOpen} className="my-4 border-y border-white/10 py-3 text-xs text-slate-300">
    <summary className="flex cursor-pointer items-baseline justify-between gap-2">
      <span className="font-semibold uppercase tracking-wider text-slate-400">XI Rating</span>
      <span className="font-pixel text-3xl leading-none text-white tabular-nums">{rating.total.toFixed(1)}<span className="ml-1 font-sans text-sm font-medium text-slate-400">/100</span></span>
    </summary>
    <div className="mt-3 h-1 overflow-hidden bg-white/10">
      <div className="h-full origin-left bg-emerald-300" style={{ transform: `scaleX(${rating.total / 100})` }} />
    </div>
    <div className="mt-4 space-y-2.5">
      {[['Quality',40,rating.quality],['Position fit',35,rating.position],['Bowling',15,rating.bowling],['Balance',10,rating.balance]].map(([label,weight,value]) =>
        <div key={label}>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">{label} <span className="text-slate-500">({weight}%)</span></span>
            <strong className="tabular-nums text-white">{value}</strong>
          </div>
          <div className="mt-1 h-1 overflow-hidden bg-white/[.07]">
            <div className="h-full origin-left bg-white/50" style={{ transform: `scaleX(${Math.min(1, value / 100)})` }} />
          </div>
        </div>)}
    </div>
    <p className="mt-4 text-[11px] leading-relaxed text-slate-500">Position fit uses IPL innings from <a href="https://cricsheet.org/" target="_blank" rel="noreferrer" className="underline">Cricsheet</a> (2008–2026), with roles for limited data.</p>
  </details>;
}
