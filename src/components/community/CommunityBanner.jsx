import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

export default function CommunityBanner() {
  return (
    <aside
      aria-label="Mini games announcement banner"
      className="relative z-50 w-full bg-[#0a0d14]/90 border-b border-white/10 backdrop-blur-md text-white transition-colors"
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-1.5 flex items-center justify-center gap-2 whitespace-nowrap text-center text-[11px] sm:text-xs">
        <span className="text-slate-300 font-medium truncate">
          <strong className="text-white font-bold">Mini Games</strong> · Solo &amp; 1v1 IPL challenges
        </span>

        <Link
          to="/mini-games"
          className="inline-flex items-center gap-1 text-emerald-200 hover:text-emerald-100 font-semibold underline underline-offset-4 decoration-emerald-200/40 hover:decoration-emerald-200 transition-all cursor-pointer shrink-0 group"
        >
          <span>Play</span>
          <ArrowRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>
    </aside>
  );
}
