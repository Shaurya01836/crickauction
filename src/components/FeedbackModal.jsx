import React, { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { MessageSquarePlus, X, Send, Star, CheckCircle2, Loader2 } from 'lucide-react';
import { db } from '../lib/firestore';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';

const CATEGORIES = [
  { id: 'general', label: 'General' },
  { id: 'bug', label: 'Bug Report' },
  { id: 'feature', label: 'Feature' },
  { id: 'ui', label: 'UI / UX' },
];

const FeedbackModal = () => {
  const location = useLocation();
  const { user } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [isTradeOpen, setIsTradeOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [category, setCategory] = useState('general');
  const [email, setEmail] = useState('');
  const [feedbackText, setFeedbackText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    const handleOpen = () => setIsOpen(true);
    const handleTradeToggle = (e) => setIsTradeOpen(Boolean(e?.detail));
    window.addEventListener('open-feedback-modal', handleOpen);
    window.addEventListener('trade-modal-toggle', handleTradeToggle);
    return () => {
      window.removeEventListener('open-feedback-modal', handleOpen);
      window.removeEventListener('trade-modal-toggle', handleTradeToggle);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  // Show feedback button strictly on landing page only
  if (location.pathname !== '/') return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!feedbackText.trim()) return;

    setIsSubmitting(true);
    setError(null);

    try {
      const isGuest = user?.isAnonymous || user?.providerData?.length === 0;
      const authType = user ? (isGuest ? 'guest' : 'google') : 'anonymous';
      const userEmail = user?.email || email.trim() || 'Not provided';
      const userName = user?.displayName || (isGuest ? 'Guest Manager' : 'Anonymous');
      const finalRating = Math.max(1, Math.min(5, Number(rating) || 1));

      await addDoc(collection(db, 'feedbacks'), {
        email: userEmail,
        userName,
        authType,
        userId: user?.uid || null,
        userPhoto: user?.photoURL || null,
        category,
        rating: finalRating,
        feedback: feedbackText.trim(),
        createdAt: serverTimestamp(),
      });
      setSubmitted(true);
    } catch {
      setError('Unable to send right now. Please try again later.');
    } finally {
      setIsSubmitting(false);
    }
  };

  function handleClose() {
    setIsOpen(false);
    setSubmitted(false);
    setError(null);
    setEmail('');
    setFeedbackText('');
    setRating(5);
    setCategory('general');
  }

  return (
    <>
      {!isTradeOpen && (
        <button
          id="feedback-fab-button"
          type="button"
          onClick={() => setIsOpen(true)}
          className="fixed bottom-5 right-5 z-[90] flex min-h-10 items-center gap-2 rounded-full border border-white/15 bg-[#0c0d10] px-3.5 py-2 text-white shadow-lg transition-transform duration-150 hover:border-white/30 active:scale-95 touch-manipulation cursor-pointer sm:bottom-6 sm:right-6"
        >
          <MessageSquarePlus className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-200">
            Feedback
          </span>
        </button>
      )}

      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="feedback-modal-title"
          className="fixed inset-0 z-[999] flex items-center justify-center p-3 sm:p-4"
        >
          {/* Solid dark backdrop (no backdrop-blur for low-end GPU smoothness) */}
          <div
            onClick={handleClose}
            className="absolute inset-0 bg-black/80"
          />

          <div className="relative z-10 w-full max-w-[400px] max-h-[90dvh] overflow-y-auto rounded-3xl border border-white/10 bg-[#0c0d10] shadow-2xl">
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close feedback dialog"
              className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white touch-manipulation cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="border-b border-white/10 px-6 pb-4 pt-6 text-center">
              <h3 id="feedback-modal-title" className="font-pixel text-sm uppercase tracking-tight text-white">
                Share Feedback
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                Help make CrickAuction better
              </p>
            </div>

            <div className="p-5 sm:p-6">
              {submitted ? (
                <div className="space-y-3 py-6 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-emerald-400/30 bg-emerald-500/10">
                    <CheckCircle2 className="h-6 w-6 text-emerald-400" />
                  </div>
                  <p className="font-pixel text-xs uppercase tracking-wider text-white">Submitted!</p>
                  <p className="text-xs text-slate-400">
                    Thanks for your response. We&apos;ll review it shortly.
                  </p>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="mt-2 h-11 w-full rounded-xl bg-white text-xs font-bold uppercase tracking-wider text-black transition-colors hover:bg-slate-200 active:scale-[0.98] touch-manipulation cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  {/* Star Rating */}
                  <div className="space-y-1.5">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Rating
                    </label>
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRating(star)}
                          onMouseEnter={() => setHoverRating(star)}
                          onMouseLeave={() => setHoverRating(0)}
                          aria-label={`Rate ${star} out of 5`}
                          className="p-1 transition-transform active:scale-95 touch-manipulation cursor-pointer focus:outline-none"
                        >
                          <Star
                            className={`h-5 w-5 transition-colors ${
                              star <= (hoverRating || rating)
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-slate-700'
                            }`}
                          />
                        </button>
                      ))}
                      {(hoverRating || rating) > 0 && (
                        <span className="ml-1.5 text-xs font-bold tabular-nums text-amber-300">
                          {hoverRating || rating} / 5
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Category */}
                  <div className="space-y-1.5">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Category
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {CATEGORIES.map((cat) => {
                        const active = category === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setCategory(cat.id)}
                            className={`min-h-10 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors touch-manipulation cursor-pointer ${
                              active
                                ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
                                : 'border-white/10 bg-white/[0.02] text-slate-400 hover:border-white/20 hover:text-white'
                            }`}
                          >
                            {cat.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Account / Email */}
                  {user ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          {user.photoURL ? (
                            <img src={user.photoURL} alt={user.displayName || 'User'} className="h-6 w-6 shrink-0 rounded-full border border-white/15 object-cover" />
                          ) : (
                            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-[10px] font-bold text-slate-200">
                              {(user.displayName || 'G')[0].toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <span className="block truncate text-xs font-semibold text-white">
                              {user.displayName || 'Guest Manager'}
                            </span>
                            <span className="block truncate text-[10px] text-slate-400">
                              {user.email || 'Guest Account'}
                            </span>
                          </div>
                        </div>
                        <span className="shrink-0 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-300">
                          {user.email ? 'Google' : 'Guest'}
                        </span>
                      </div>

                      {!user.email && (
                        <div className="space-y-1.5">
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Contact Email <span className="font-normal normal-case text-slate-500">(optional)</span>
                          </label>
                          <input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="your@email.com"
                            className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-xs text-white placeholder:text-slate-600 focus:border-white/30 focus:outline-none"
                          />
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Email <span className="font-normal normal-case text-slate-500">(optional)</span>
                      </label>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="your@email.com"
                        className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-xs text-white placeholder:text-slate-600 focus:border-white/30 focus:outline-none"
                      />
                    </div>
                  )}

                  {/* Message */}
                  <div className="space-y-1.5">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Message <span className="text-emerald-300">*</span>
                    </label>
                    <textarea
                      required
                      rows={3}
                      value={feedbackText}
                      onChange={(e) => setFeedbackText(e.target.value)}
                      placeholder="Bugs, ideas, improvements..."
                      className="w-full resize-none rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-xs text-white placeholder:text-slate-600 focus:border-white/30 focus:outline-none"
                    />
                  </div>

                  {error && (
                    <p className="rounded-xl border border-rose-500/20 bg-rose-500/10 p-2.5 text-xs font-medium text-rose-300">
                      {error}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={isSubmitting || !feedbackText.trim()}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-white text-xs font-bold uppercase tracking-wider text-black transition-colors hover:bg-slate-200 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 touch-manipulation cursor-pointer"
                  >
                    {isSubmitting ? (
                      <><Loader2 className="h-4 w-4 animate-spin" /><span>Sending...</span></>
                    ) : (
                      <><Send className="h-3.5 w-3.5" /><span>Submit Feedback</span></>
                    )}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default FeedbackModal;
