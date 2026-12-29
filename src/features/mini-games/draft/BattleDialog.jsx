import { useEffect, useRef } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

export default function BattleDialog({ children, onBack, label = 'Private challenge', className = 'max-w-sm has-[section[data-results]]:max-w-2xl' }) {
  const ref = useRef(null);
  const navigate = useNavigate();
  useEffect(() => { ref.current.showModal(); }, []);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={e => { if (onBack) { e.preventDefault(); onBack(); } else navigate('/mini-games'); }}
      className={`m-auto w-[calc(100%-1.5rem)] rounded-3xl border border-white/10 bg-[#0c0d10] p-4 text-white shadow-2xl backdrop:bg-black/75 sm:p-5 ${className}`}
    >
      {onBack
        ? <button type="button" onClick={onBack} className="mb-2 inline-flex min-h-10 cursor-pointer items-center gap-1 text-sm text-slate-300 hover:text-white"><ArrowLeft size={16} /> Back</button>
        : <Link to="/mini-games" className="mb-2 inline-flex min-h-10 items-center gap-1 text-sm text-slate-300 hover:text-white"><ArrowLeft size={16} /> Back</Link>}
      {children}
    </dialog>
  );
}

