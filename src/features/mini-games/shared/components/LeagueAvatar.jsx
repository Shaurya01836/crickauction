import { useState } from 'react';

const avatarTones = [
  'bg-emerald-400/15 text-emerald-200 border-emerald-300/25',
  'bg-sky-400/15 text-sky-200 border-sky-300/25',
  'bg-amber-400/15 text-amber-200 border-amber-300/25',
  'bg-rose-400/15 text-rose-200 border-rose-300/25',
  'bg-violet-400/15 text-violet-200 border-violet-300/25',
  'bg-cyan-400/15 text-cyan-200 border-cyan-300/25',
];

export default function LeagueAvatar({ name = '?', photo = null, size = 'md' }) {
  const [broken, setBroken] = useState(false);
  const clean = String(name || '?').trim();
  const initial = clean[0]?.toUpperCase() || '?';
  let hash = 0;
  for (let i = 0; i < clean.length; i++) hash = (hash * 31 + clean.charCodeAt(i)) | 0;
  const tone = avatarTones[Math.abs(hash) % avatarTones.length];
  const dims = size === 'lg' ? 'size-12 text-lg' : 'size-9 text-sm';

  if (photo && !broken) {
    return (
      <img
        src={photo}
        alt=""
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setBroken(true)}
        className={`shrink-0 rounded-full border border-white/10 object-cover ${dims}`}
      />
    );
  }
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-full border font-bold ${dims} ${tone}`}>
      {initial}
    </span>
  );
}

