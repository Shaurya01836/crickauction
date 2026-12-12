import React, { useState } from 'react';
import { MessageSquare } from 'lucide-react';
import { DEV_NOTE_CONFIG } from '../../data/feedback';

export default function DevNote() {
  const [avatarError, setAvatarError] = useState(false);

  const openFeedback = () => {
    window.dispatchEvent(new CustomEvent('open-feedback-modal'));

  };

  return (
    <aside className="rounded-3xl border border-white/10 bg-[#0c0d10] p-5 sm:p-6">
      <div>
        {/* Header with Photo & Heading */}
        <div className="flex items-center gap-3.5 mb-5 pb-4 border-b border-white/5">
          <div className="relative w-12 h-12 rounded-2xl overflow-hidden bg-white/5 border border-white/10 shrink-0 shadow-md">
            {!avatarError ? (
              <img
                src={DEV_NOTE_CONFIG.avatarUrl}
                alt={DEV_NOTE_CONFIG.name}
                onError={() => setAvatarError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center font-pixel text-xs text-slate-300">
                SU
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-pixel text-sm sm:text-base tracking-tight text-white">
                {DEV_NOTE_CONFIG.heading}
              </h3>
            </div>
            <p className="text-xs text-slate-400 font-medium">
              {DEV_NOTE_CONFIG.name} • {DEV_NOTE_CONFIG.role}
            </p>
          </div>
        </div>

        {/* Note Body */}
        <p className="text-sm leading-6 text-slate-300 font-normal mb-6">
          {DEV_NOTE_CONFIG.copy}
        </p>

        {/* What Keeps This Alive Strip */}
        <div className="mb-6">

          <div className="flex flex-wrap gap-2">
            {DEV_NOTE_CONFIG.chips.map((chip, idx) => (
              <span
                key={idx}
                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white/5 text-xs text-slate-300"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-300/80" />
                {chip}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Action Buttons Row */}
      <div className="pt-4 border-t border-white/5 flex flex-wrap items-center gap-3">
        {/* Send feedback primary button */}
        <button
          type="button"
          onClick={openFeedback}
          className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-200 text-sm font-bold text-emerald-950 transition-colors hover:bg-emerald-100 active:bg-emerald-300"
        >
          <MessageSquare size={16} aria-hidden="true" />
          <span>{DEV_NOTE_CONFIG.feedbackBtnText}</span>
        </button>
      </div>
    </aside>
  );
}
