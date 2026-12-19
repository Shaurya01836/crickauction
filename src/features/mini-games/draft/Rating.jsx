export default function Rating({rating}) {
  return <details className="mb-2 rounded-xl bg-white/5 p-3 text-xs text-slate-300">
    <summary className="cursor-pointer">
      <strong className="text-xl text-white tabular-nums">{rating.total.toFixed(1)}</strong> / 100
      <span className="mt-1 block">XI rating breakdown</span>
    </summary>
    {[['Quality',50,rating.quality],['Position fit',25,rating.position],['Bowling',15,rating.bowling],['Balance',10,rating.balance]].map(([label,weight,value]) =>
      <div className="mt-2 flex flex-wrap justify-between gap-1" key={label}>
        <span>{label} ({weight}%)</span><strong>{value}</strong>
      </div>)}
    <p className="mt-3 text-slate-400">Position fit uses IPL innings from <a href="https://cricsheet.org/" target="_blank" rel="noreferrer" className="underline">Cricsheet</a> (2008–2026), with roles for limited data.</p>
  </details>;
}
