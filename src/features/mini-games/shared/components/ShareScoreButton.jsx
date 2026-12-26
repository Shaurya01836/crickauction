import { useState } from 'react';
import { Check, Share2 } from 'lucide-react';

export default function ShareScoreButton({ title, text, path, className = '' }) {
  const [copied, setCopied] = useState(false);

  async function handleShare() {
    const url = `${window.location.origin}${path}`;
    if (navigator.share) {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { /* ignore clipboard errors */ }
  }

  return (
    <button type="button" onClick={handleShare} className={className}>
      {copied ? <Check size={16} /> : <Share2 size={16} />}
      {copied ? 'Copied!' : 'Share'}
    </button>
  );
}

