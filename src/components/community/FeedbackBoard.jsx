import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { FEEDBACK_COLUMNS, FEEDBACK_ITEMS } from '../../data/feedback';

const sections = FEEDBACK_COLUMNS.map(column => ({
  ...column,
  items: FEEDBACK_ITEMS.filter(item => item.status === column.id),
}));

export default function FeedbackBoard() {
  const [active, setActive] = useState(sections[0]);
  const [expandedId, setExpandedId] = useState(null);

  return (
    <div className="min-w-0 rounded-3xl border border-white/10 bg-[#0c0d10] p-3 sm:p-5">
      <div role="group" aria-label="Filter updates" className="mb-2 flex rounded-2xl bg-black/40 p-1">
        {sections.map(section => (
          <button
            key={section.id}
            type="button"
            aria-pressed={active.id === section.id}
            onClick={() => setActive(section)}
            className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl text-xs font-semibold text-slate-400 transition-colors hover:text-white sm:text-sm ${
              section.id === 'shipped'
                ? 'aria-pressed:bg-emerald-300/10 aria-pressed:text-emerald-200'
                : 'aria-pressed:bg-amber-300/10 aria-pressed:text-amber-200'
            }`}
          >
            <span className="lowercase first-letter:uppercase">{section.label}</span>
            <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] tabular-nums">{section.items.length}</span>
          </button>
        ))}
      </div>
      <div className="divide-y divide-white/10">
        {active.items.length === 0 && <p className="py-8 text-center text-sm text-slate-400">No updates yet.</p>}
        {active.items.map(item => {
          const expanded = expandedId === item.id;
          return (
            <article key={item.id} className="px-1 sm:px-2">
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={item.id}
                onClick={() => setExpandedId(expanded ? null : item.id)}
                className="group flex w-full cursor-pointer items-center gap-3 rounded-lg py-4 text-left focus-visible:outline-emerald-200"
              >
                <span className="flex-1">
                  <span className={`text-[10px] font-bold tracking-widest ${active.id === 'shipped' ? 'text-emerald-300' : 'text-amber-300'}`}>{item.tag}</span>
                  <span className="mt-1 block text-sm font-bold text-white sm:text-base">{item.title}</span>
                  <span className="mt-1 block text-xs leading-relaxed text-slate-400 sm:text-sm">{item.note}</span>
                </span>
                <ChevronDown aria-hidden="true" size={18} className={`shrink-0 text-slate-400 group-hover:text-white motion-safe:transition-transform ${expanded ? 'rotate-180' : ''}`} />
              </button>
              <div id={item.id} aria-hidden={!expanded} className={`grid motion-safe:transition-[grid-template-rows] motion-safe:duration-200 ${expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
                <div className="overflow-hidden">
                  <p className="mb-4 rounded-xl bg-white/[0.04] p-3 text-sm leading-relaxed text-slate-300">{item.detail}</p>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
