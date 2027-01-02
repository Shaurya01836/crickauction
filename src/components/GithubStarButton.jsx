import React, { useState, useEffect } from 'react';
import { Star } from 'lucide-react';

const CACHE_KEY = 'ca_gh_stars';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

function formatStars(count) {
  return count >= 1000 ? `${(count / 1000).toFixed(1)}K` : String(count);
}

function readCachedStars() {
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (raw && typeof raw.value === 'string' && typeof raw.at === 'number') {
      return { value: raw.value, fresh: Date.now() - raw.at < CACHE_TTL_MS };
    }
  } catch { /* storage blocked */ }
  return null;
}

const GithubStarButton = ({ className = '' }) => {
  const [stars, setStars] = useState(() => readCachedStars()?.value ?? '—');

  useEffect(() => {
    const cached = readCachedStars();
    if (cached?.fresh) return;
    let active = true;
    const fetchStars = async () => {
      try {
        const response = await fetch('https://api.github.com/repos/Shaurya01836/ipl-auction');
        if (!response.ok) return;
        const data = await response.json();
        if (typeof data?.stargazers_count !== 'number') return;
        const formatted = formatStars(data.stargazers_count);
        try { localStorage.setItem(CACHE_KEY, JSON.stringify({ value: formatted, at: Date.now() })); } catch { /* storage blocked */ }
        if (active) setStars(formatted);
      } catch {
        // Offline or blocked GitHub API must never break or spam the homepage console.
      }
    };
    fetchStars();
    return () => { active = false; };
  }, []);

  return (
    <a
      href="https://github.com/Shaurya01836/ipl-auction"
      target="_blank"
      rel="noopener noreferrer"
      aria-label="View on GitHub"
      className={`inline-flex items-center gap-2 min-h-[36px] bg-[#050505]/20 hover:bg-[#050505]/95 active:scale-95 backdrop-blur-md border border-white/10 hover:border-white/20 px-2.5 sm:px-3 py-2 rounded-full transition-all duration-300 group shadow-md ${className}`}
    >
      <svg viewBox="0 0 24 24" width="16" height="16" className="fill-white/80 group-hover:fill-white transition-colors duration-300 shrink-0">
        <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.22-1.552 3.32-1.23 3.32-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
      </svg>
      <span className="hidden sm:inline text-[11px] font-bold text-gray-300 group-hover:text-white transition-colors">Github</span>
      <div className="flex items-center gap-1.5 border-l border-white/10 pl-2">
        <Star size={12} className="text-yellow-500/70 fill-yellow-500 transition-all duration-300 shrink-0" />
        <span className="inline-block min-w-[2.2ch] text-center text-[10px] font-black text-white/60 group-hover:text-white transition-colors duration-300 uppercase tracking-[0.15em] pt-0.5 tabular-nums">
          {stars}
        </span>

      </div>
    </a>
  );
};

export default GithubStarButton;
