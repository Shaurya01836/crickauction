import { ArrowDown, ArrowRight, ArrowUp, Check, MousePointer2, X } from 'lucide-react';
import { TEAMS } from '../../../../data/teams.js';
import { spinStyle, step, wheelBackground } from '../../draft/wheel.js';

function StageFrame({ children, glow }) {
  return (
    <div
      aria-hidden="true"
      className="relative flex h-36 select-none items-center justify-center overflow-hidden border-b border-white/10 bg-[#10121a] sm:h-56"
      style={{ backgroundImage: `radial-gradient(ellipse at 50% 110%, ${glow}, transparent 85%)` }}
    >
      <div className="relative shrink-0 scale-75 motion-safe:transition-transform motion-safe:duration-300 sm:scale-100 sm:motion-safe:group-hover:scale-105">
        {children}
      </div>
    </div>
  );
}

export function StatLadderStage() {
  return (
    <StageFrame glow="#0e7490">
      <div className="flex w-56 flex-col gap-2 rounded-2xl border border-sky-200/30 bg-[#0b131c] p-3 shadow-[0_7px_0_#060d14,0_18px_24px_#0006]">
        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-sky-200">
          <span>20,000 Runs</span>
          <span>3/5</span>
        </div>
        <div className="text-center font-pixel text-base tabular-nums text-white">13,420 / 20k</div>
        <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
          <div className="h-full w-2/3 rounded-full bg-emerald-300" />
        </div>
        <div className="grid grid-cols-2 gap-1.5 text-[11px] font-semibold">
          {[['MS Dhoni', true], ['K. Nair', false], ['R. Ashwin', false], ['S. Gill', false]].map(([name, ok]) => (
            <div key={name} className={`flex items-center justify-between rounded-lg border px-2 py-1.5 ${ok ? 'border-emerald-200/60 bg-emerald-200/15 text-white' : 'border-white/10 bg-white/[.03] text-slate-300'}`}>
              <span className="truncate">{name}</span>
              {ok && <Check size={12} className="shrink-0 text-emerald-200" />}
            </div>
          ))}
        </div>
      </div>
    </StageFrame>
  );
}

export function StatAuctionStage() {
  return <StageFrame glow="#352c64">
    <div className="w-64 rounded-xl border border-white/15 bg-[#0c0d10] p-2 shadow-[0_6px_0_#19192b,0_14px_24px_#0006]">
      <div className="mb-1 flex items-center justify-between border-b border-white/10 px-1.5 pb-2 pt-1">
        <span className="font-pixel text-sm text-white">Most sixes?</span>
        <span className="text-[11px] font-semibold text-slate-400">Purse <strong className="text-white">₹40 Cr</strong></span>
      </div>
      {[['MI','Rohit Sharma',10],['RCB','Virat Kohli',12],['CSK','MS Dhoni',8],['KKR','Andre Russell',6]].map(([team,name,price]) => {
        const selected = team === 'MI';
        return <div key={team} className={'relative flex h-8 items-center gap-2 rounded-md px-2 text-xs font-semibold ' +
          (selected ? 'bg-indigo-200 text-slate-950' : 'text-slate-200')}>
          <img src={'/logos/' + team + '.svg'} alt="" className="size-5 object-contain" />
          {name}
          <span className="ml-auto font-bold tabular-nums">₹{price} Cr</span>
          {selected && <MousePointer2 size={21} className="absolute -bottom-2 right-14 fill-white text-black motion-safe:transition-transform motion-safe:group-hover:-translate-y-1" />}
        </div>;
      })}
    </div>
  </StageFrame>;
}

export function StatDuelStage() {
  return (
    <StageFrame glow="#0f766e">
      <div className="flex w-56 -rotate-3 flex-col gap-3 rounded-2xl border border-emerald-200/35 bg-[#0a1d1c] p-3.5 shadow-[0_7px_0_#041211,0_18px_24px_#0006]">
        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-emerald-200/80">
          <span>Sixes</span>
          <span className="rounded bg-emerald-200/15 px-1.5 py-0.5 text-emerald-200">1v1</span>
        </div>
        <div className="text-center font-pixel text-2xl leading-none text-white">240<span className="ml-1 text-emerald-300">?</span></div>
        <div className="grid grid-cols-2 gap-1.5 text-[10px] font-bold uppercase">
          <span className="inline-flex items-center justify-center gap-1 rounded-lg border border-amber-300/35 bg-amber-300/10 py-1.5 text-amber-200">
            <ArrowDown size={11} strokeWidth={3} /> Under
          </span>
          <span className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-200 py-1.5 text-black shadow-[inset_0_-3px_#34d399]">
            <ArrowUp size={11} strokeWidth={3} /> Over
          </span>
        </div>
      </div>
    </StageFrame>
  );
}

export function RankingStage() {
  return (
    <StageFrame glow="#8c5014">
      <div className="flex items-center -space-x-7 font-pixel">
        {['2', '?', '1'].map((text, i) => (
          <div key={text} className={`grid h-32 w-24 place-items-center rounded-2xl border-2 text-5xl shadow-xl ${i === 1 ? 'z-10 -translate-y-2 border-amber-100 bg-amber-300 text-slate-950' : 'border-amber-200/60 bg-[#302116] text-amber-200 first:-rotate-12 last:rotate-12'}`}>{text}</div>
        ))}
      </div>
    </StageFrame>
  );
}

export function RouletteStage() {
  return (
    <StageFrame glow="#12566a">
      <div className="relative grid size-44 place-items-center rounded-full bg-slate-950 shadow-[0_6px_0_#050b16,0_14px_26px_#0008] ring-2 ring-cyan-100/60 sm:size-48">
        <div className="absolute inset-1 rounded-full motion-safe:transition-transform motion-safe:duration-700 motion-safe:ease-out motion-safe:group-hover:rotate-[108deg]" style={{ background: wheelBackground }}>
          {TEAMS.map((team, i) => (
            <div key={team.id} className="absolute inset-0 flex justify-center pt-2" style={{ transform: `rotate(${i * step}deg)` }}>
              <img src={team.logo} loading="lazy" alt="" className="size-8 rounded-full bg-white p-0.5 object-contain shadow-md sm:size-9" style={{ transform: `rotate(${-i * step}deg)` }} />
            </div>
          ))}
        </div>
        <span className={`${spinStyle} relative grid size-16 place-items-center text-lg`}>SPIN</span>
        <span className="absolute -top-2 border-x-[10px] border-t-[18px] border-x-transparent border-t-white drop-shadow-md" />
      </div>
    </StageFrame>
  );
}

export function CricketGridStage() {
  return (
    <StageFrame glow="#117762">
      <div className="grid -rotate-6 grid-cols-3 gap-1.5 rounded-2xl border border-emerald-200/30 bg-[#092523] p-2.5 shadow-[0_7px_0_#041817,0_18px_24px_#0006]">
        {['CSK', 'MI', 'RCB'].map(team => (
          <span key={team} className="text-center text-xs font-black tracking-wider text-emerald-100">{team}</span>
        ))}
        {['7', '45', '?', '', 'check', '18', 'check', '', ''].map((cell, index) => (
          <div
            key={index}
            className={`grid h-10 w-16 place-items-center rounded-lg border font-pixel text-lg ${
              cell === '?' ? 'scale-110 border-white bg-white text-emerald-950 shadow-lg' :
              cell ? 'border-emerald-100/50 bg-[#87f5cf] text-[#073b31] shadow-[inset_0_-4px_#39bf95]' :
              'border-white/10 bg-white/10'
            }`}
          >
            {cell === 'check' ? <Check strokeWidth={4} /> : cell}
          </div>
        ))}
      </div>
    </StageFrame>
  );
}

export function HigherOrLowerStage() {
  return (
    <StageFrame glow="#633fad">
      <div className="flex items-center">
        {[{ number: 18, color: '#ff785e', Icon: ArrowUp }, { number: 45, color: '#69bcff', Icon: ArrowDown }].map(({ number, color, Icon }) => (
          <div key={number} style={{ '--kit': color }}
            className="flex h-40 w-32 flex-col items-center justify-center gap-2 rounded-2xl border border-white/30 bg-gradient-to-b from-[#37334f] to-[#161426] shadow-[0_6px_0_#0e0b20,0_18px_24px_#0005] first:-rotate-[10deg] last:rotate-[10deg]">
            <div className="grid h-20 w-24 place-items-center bg-[var(--kit)] pt-3 font-pixel text-2xl text-black/80"
              style={{
                clipPath: 'polygon(32% 0,40% 0,44% 8%,56% 8%,60% 0,68% 0,100% 24%,89% 49%,77% 41%,77% 100%,23% 100%,23% 41%,11% 49%,0 24%)',
                backgroundImage: 'repeating-linear-gradient(120deg,transparent 0 6px,#0001 6px 9px)',
              }}>
              {number}
            </div>
            <Icon size={29} strokeWidth={3} color={color} />
          </div>
        ))}
        <span className="absolute left-1/2 top-1/2 grid size-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-4 border-[#201b35] bg-[#c5adff] font-pixel text-lg text-[#201b35]">VS</span>
      </div>
    </StageFrame>
  );
}

export function CareerPathStage() {
  const teams = ['DC', 'MI', 'KKR', 'RCB'];
  const letters = ['', '', 'n', '', '', 'h'];
  return (
    <StageFrame glow="#0284c7">
      <div className="flex -rotate-3 flex-col items-center gap-3 rounded-2xl border border-sky-200/30 bg-[#081a2b] p-3.5 shadow-[0_7px_0_#04101c,0_18px_24px_#0006]">
        <div className="flex items-center gap-1.5">
          {teams.map((t, idx) => (
            <div key={t} className="flex items-center gap-1">
              <span className="rounded-lg border border-sky-200/40 bg-[#38bdf8] px-2.5 py-1.5 font-pixel text-[10px] text-[#052236] shadow-[inset_0_-3px_#0284c7]">
                {t}
              </span>
              {idx < teams.length - 1 && <ArrowRight size={11} strokeWidth={3} className="text-sky-300/80" />}
            </div>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          {letters.map((ch, idx) => (
            <div
              key={idx}
              className={`grid h-9 w-8 place-items-center rounded-lg border font-pixel text-xs uppercase ${
                ch
                  ? 'border-sky-100/60 bg-[#38bdf8] text-[#052236] shadow-[inset_0_-3px_#0284c7]'
                  : 'border-white/15 bg-white/10 text-transparent'
              }`}
            >
              {ch || '.'}
            </div>
          ))}
        </div>
      </div>
    </StageFrame>
  );
}

export function OddOneOutStage() {
  const jerseys = [
    { label: 'MI', color: '#60a5fa', odd: false },
    { label: 'MI', color: '#60a5fa', odd: false },
    { label: '?', color: '#fb7185', odd: true },
    { label: 'MI', color: '#60a5fa', odd: false },
  ];
  return (
    <StageFrame glow="#be123c">
      <div className="grid rotate-3 grid-cols-2 gap-2.5 rounded-2xl border border-rose-200/30 bg-[#230913] p-3 shadow-[0_7px_0_#13040a,0_18px_24px_#0006]">
        {jerseys.map((j, idx) => (
          <div
            key={idx}
            className={`relative flex h-16 w-24 items-center justify-center rounded-xl border ${
              j.odd
                ? 'scale-110 -rotate-3 border-white bg-[#fb7185] text-[#2a0612] shadow-lg'
                : 'border-white/15 bg-white/10'
            }`}
          >
            {j.odd ? (
              <span className="inline-flex items-center gap-1 font-pixel text-sm">
                <X size={15} strokeWidth={4} /> ?
              </span>
            ) : (
              <div
                className="grid h-11 w-14 place-items-center pt-1 font-pixel text-[9px] text-black/85"
                style={{
                  backgroundColor: j.color,
                  clipPath: 'polygon(32% 0,40% 0,44% 8%,56% 8%,60% 0,68% 0,100% 24%,89% 49%,77% 41%,77% 100%,23% 100%,23% 41%,11% 49%,0 24%)',
                  backgroundImage: 'repeating-linear-gradient(120deg,transparent 0 5px,#0001 5px 7px)',
                }}
              >
                {j.label}
              </div>
            )}
          </div>
        ))}
      </div>
    </StageFrame>
  );
}
