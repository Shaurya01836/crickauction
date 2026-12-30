import React, { useState, useEffect, useRef } from 'react';
import { AD_SLOTS } from '../lib/adSlots.js';
import { detectAdBlocker } from '../lib/adBlockDetect';

const DEFAULT_CLIENT_ID = 'ca-pub-2952599241278941';

const ensureAdSenseScript = (clientId, onFailure) => {
  if (typeof document === 'undefined') return;
  let script = document.querySelector('script[src*="adsbygoogle.js"]');
  if (!script) {
    script = document.createElement('script');
    script.id = 'google-adsense-script';
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${clientId}`;
    document.head.appendChild(script);
  }
  const failed = () => {
    script.dataset.failed = 'true';
    onFailure();
  };
  if (script.dataset.failed === 'true') {
    onFailure();
    return;
  }
  script.addEventListener('error', failed, { once: true });
  return () => script.removeEventListener('error', failed);
};

const AdBlockedNotice = ({ compact = false }) => (
  <div
    className={`w-full bg-[#0c0d10] border border-white/10 text-center shadow-[0_24px_60px_-15px_rgba(0,0,0,0.85)] ${
      compact ? 'rounded-xl px-3 py-2.5' : 'rounded-[1.5rem] px-5 py-6'
    }`}
  >
    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-slate-400 font-pixel text-[8px] uppercase tracking-wider mb-2">
      Ad Blocker Detected
    </div>
    <p
      className={`font-pixel uppercase tracking-tight text-white ${
        compact ? 'text-[10px]' : 'text-xs sm:text-sm'
      }`}
    >
      Please turn off your ad blocker
    </p>
    <p
      className={`text-slate-400 font-sans leading-relaxed mt-1 ${
        compact ? 'text-[10px]' : 'text-xs'
      }`}
    >
      Disable your ad blocker for this site to keep CrickAuction 100% free.
    </p>
  </div>
);

/**
 * Mounts <ins class="adsbygoogle"> imperatively inside a React-owned div so
 * ad blockers removing the <ins> node cannot cause React NotFoundError crashes.
 */
const AdIns = ({
  slot,
  clientId,
  adRef,
  format = 'auto',
  responsive = 'true',
}) => {
  const hostRef = useRef(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    host.innerHTML = '';

    const ins = document.createElement('ins');
    ins.className = 'adsbygoogle';
    Object.assign(ins.style, { display: 'block', width: '100%' });
    ins.setAttribute('data-ad-client', clientId);
    ins.setAttribute('data-ad-slot', slot);
    if (format) ins.setAttribute('data-ad-format', format);
    if (responsive) ins.setAttribute('data-full-width-responsive', responsive);

    // AdSense can pick the first available ins, including one in a hidden tab.
    adRef.current = { host, ins };

    return () => {
      adRef.current = null;
      host.innerHTML = '';
    };
  }, [slot, clientId, format, responsive, adRef]);

  return <div ref={hostRef} className="w-full" style={{ minHeight: 50 }} />;
};

/**
 * Shared AdSense lifecycle hook:
 * - Pushes ads only once layout width > 0 (retries via ResizeObserver + IntersectionObserver so hidden/animating tabs never get stuck uninitialized)
 * - Hides unfilled slots via MutationObserver
 */
const useAdSenseSlot = ({
  slot,
  clientId,
  label = 'AdSlot',
}) => {
  const adRef = useRef(null);
  const unit = React.useMemo(() => ({ slot, clientId }), [slot, clientId]);
  const [unfilled, setUnfilled] = useState(() =>
    document.querySelector('script[src*="adsbygoogle.js"][data-failed="true"]') ? unit : null
  );
  const isUnfilled = unfilled === unit;
  const [isAdBlocked, setIsAdBlocked] = useState(() => detectAdBlocker());

  useEffect(() => {
    const el = adRef.current?.ins;
    if (!el || isUnfilled || isAdBlocked) return;

    const checkStatus = () => {
      if (el.getAttribute('data-ad-status') === 'unfilled') {
        setUnfilled(unit);
      }
    };

    checkStatus();

    const observer = new MutationObserver(checkStatus);
    observer.observe(el, { attributes: true, attributeFilter: ['data-ad-status'] });
    return () => observer.disconnect();
  }, [unit, isUnfilled, isAdBlocked]);

  useEffect(() => {
    if (!slot || !clientId || isUnfilled || isAdBlocked) return;

    if (!adRef.current) return;
    const { host, ins } = adRef.current;
    const arena = host.closest('.auction-room-shell main');
    const gameBanner = host.closest('[data-stat-banner]');
    const viewport = gameBanner && window.visualViewport;
    const threshold = arena ? 1 : 0.5;
    const observes = typeof IntersectionObserver !== 'undefined';
    let visible = !observes;
    let io, ro, frame, detachError;
    let stopped = false;
    const cleanup = () => {
      stopped = true;
      if (frame !== undefined) cancelAnimationFrame(frame);
      io?.disconnect();
      ro?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      viewport?.removeEventListener('resize', tryPush);
      viewport?.removeEventListener('scroll', tryPush);
      if (!observes) window.removeEventListener('scroll', tryPush, true);
    };

    const tryPush = () => {
      if (!visible || document.hidden || stopped || !host.isConnected) return;
      const rect = host.getBoundingClientRect();
      if (rect.width < 100 || rect.height <= 0 ||
          Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0) < rect.height * threshold ||
          window.getComputedStyle(host).visibility === 'hidden') return;
      const bounds = arena?.getBoundingClientRect();
      if (bounds && (rect.top < bounds.top || rect.bottom > bounds.bottom)) return;
      const mobile = gameBanner && !window.matchMedia('(min-width: 640px)').matches;
      const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
      const space = bottom - rect.top;
      if (mobile && (rect.top < (viewport?.offsetTop ?? 0) || space < 50)) return;
      if (detectAdBlocker()) {
        setIsAdBlocked(true);
        return;
      }
      if (ins.getAttribute('data-adsbygoogle-status') || ins.children.length > 0) {
        cleanup();
        return;
      }
      // Choose once when visible, even if the device rotated before loading.
      if (gameBanner && !mobile) {
        ins.dataset.adSlot = AD_SLOTS.tablet;
      }
      // Keep the game's bottom padding clear before allowing a larger responsive ad.
      const main = mobile && host.closest('main');
      const padding = main ? parseFloat(getComputedStyle(main).paddingBottom) : 0;
      const arenaSpace = bounds ? bounds.bottom - rect.top : Infinity;
      const arenaMobile = Boolean(bounds) && !window.matchMedia('(min-width: 768px)').matches;
      if (arenaMobile && arenaSpace < 50) return;
      if (arenaMobile || (bounds && arenaSpace < 250) || (mobile && space - padding < 270)) {
        const room = bounds ? arenaSpace : space;
        const height = arenaMobile && room >= 260 ? '250px' : room >= 110 ? '100px' : '50px';
        ins.style.height = height;
        host.style.minHeight = height;
        delete ins.dataset.adFormat;
        delete ins.dataset.fullWidthResponsive;
      }
      try {
        detachError = ensureAdSenseScript(clientId, () => setUnfilled(unit));
        if (!detachError) return cleanup();
        host.appendChild(ins);
        (window.adsbygoogle = window.adsbygoogle || []).push({});
        cleanup();
      } catch (err) {
        cleanup();
        if (!ins.hasAttribute('data-adsbygoogle-status') && !ins.children.length) {
          setUnfilled(unit);
        }
        if (import.meta.env.DEV) {
          console.warn(`[${label}] AdSense push error:`, err);
        }
      }
    };

    const onVisibility = () => {
      if (!io) return tryPush();
      visible = false;
      io.disconnect();
      if (!document.hidden) io.observe(host);
    };
    document.addEventListener('visibilitychange', onVisibility);
    viewport?.addEventListener('resize', tryPush);
    viewport?.addEventListener('scroll', tryPush);
    if (observes) {
      io = new IntersectionObserver(entries => {
        const entry = entries[entries.length - 1];
        visible = entry.isIntersecting && entry.intersectionRatio >= threshold;
        tryPush();
      }, { threshold: gameBanner ? [threshold, 1] : threshold });
      io.observe(host);
    } else {
      window.addEventListener('scroll', tryPush, true);
      frame = requestAnimationFrame(tryPush);
    }
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(tryPush);
      ro.observe(host);
    }
    return () => {
      cleanup();
      detachError?.();
    };
  }, [slot, clientId, unit, isUnfilled, isAdBlocked, label]);

  return { adRef, isUnfilled, isAdBlocked };
};

export const LandingFeedAd = () => {
  const slot = AD_SLOTS.landingFeed;
  const clientId = import.meta.env.VITE_ADSENSE_CLIENT_ID || DEFAULT_CLIENT_ID;
  const { adRef, isUnfilled, isAdBlocked } = useAdSenseSlot({ slot, clientId, label: 'LandingFeedAd' });
  if (!slot || !clientId || isUnfilled) return null;
  if (isAdBlocked) return <div className="hidden sm:block"><AdBlockedNotice /></div>;

  return (
    <>
      {/* Divider between Signings and Sponsored Ad (Desktop/Laptop only) */}
      <div className="hidden sm:block w-full h-px bg-white/10 my-2.5 sm:my-3" />

      {/* Bottom Half: Sponsored Display Ad (Desktop/Laptop only) */}
      <div className="hidden sm:flex flex-col flex-1 min-h-0 pt-0.5">
        <div className="flex items-center justify-between mb-1.5 px-0.5">
          <span className="text-[9px] font-pixel uppercase tracking-widest text-gray-500">
            Advertisements
          </span>
        </div>
        <div className="w-full text-center overflow-hidden rounded-xl border border-white/5 bg-white/[0.015] p-2 min-h-[140px] flex items-center justify-center">
          <AdIns slot={slot} clientId={clientId} adRef={adRef} />
        </div>
      </div>
    </>
  );
};

export const AuctionRoomAd = ({
  slot = AD_SLOTS.arena,
  className = '',
}) => {
  const clientId = import.meta.env.VITE_ADSENSE_CLIENT_ID || DEFAULT_CLIENT_ID;
  const { adRef, isUnfilled, isAdBlocked } = useAdSenseSlot({ slot, clientId });
  if (!slot || !clientId || isUnfilled) return null;

  return (
    <div className={`w-full block text-center ${className}`}>
      {isAdBlocked ? <AdBlockedNotice compact /> : (
        <div className="w-full text-center overflow-hidden min-h-[50px]">
          <span className="mb-1 block text-[9px] uppercase tracking-widest text-slate-500 md:hidden">
            Advertisement
          </span>
          <AdIns slot={slot} clientId={clientId} adRef={adRef} />
        </div>
      )}
    </div>
  );
};

export const AuctionSidebarActivityAd = ({
  slot = AD_SLOTS.activitySidebar,
  className = '',
}) => {
  const clientId = import.meta.env.VITE_ADSENSE_CLIENT_ID || DEFAULT_CLIENT_ID;
  const { adRef, isUnfilled, isAdBlocked } = useAdSenseSlot({
    slot,
    clientId,
    label: 'AuctionSidebarActivityAd',
  });

  if (!slot || !clientId || isUnfilled) return null;
  if (isAdBlocked) {
    return (
      <div className={`hidden md:flex w-full shrink-0 p-2 sm:p-2.5 ${className}`}>
        <AdBlockedNotice compact />
      </div>
    );
  }

  return (
    <div
      className={`hidden md:flex w-full shrink-0 border-b border-white/10 bg-[#0c0d10]/95 backdrop-blur-md p-2 sm:p-2.5 overflow-hidden flex-col items-center ${className}`}
    >
      <div className="w-full flex items-center justify-between pb-1 mb-1 border-b border-white/5 px-0.5">
        <span className="text-[8px] font-black uppercase tracking-[0.2em] text-gray-500">
          Advertisements
        </span>
      </div>
      <div className="w-full block min-h-[50px] overflow-hidden text-center">
        <AdIns
          slot={slot}
          clientId={clientId}
          adRef={adRef}
          format="rectangle, horizontal"
        />
      </div>
    </div>
  );
};

export const AuctionTeamsInFeedAd = ({
  slot = AD_SLOTS.teams,
  className = '',
}) => {
  const clientId = import.meta.env.VITE_ADSENSE_CLIENT_ID || DEFAULT_CLIENT_ID;
  const { adRef, isUnfilled, isAdBlocked } = useAdSenseSlot({
    slot,
    clientId,
    label: 'AuctionTeamsInFeedAd',
  });

  if (!slot || !clientId || isUnfilled) return null;
  if (isAdBlocked) {
    return (
      <div className={`my-2 ${className}`}>
        <AdBlockedNotice compact />
      </div>
    );
  }

  return (
    <div className={`my-2 p-2 rounded-xl border border-white/10 bg-[#0e1015]/90 overflow-hidden ${className}`}>
      <div className="flex items-center justify-between pb-1 mb-1 border-b border-white/5 px-1">
        <span className="text-[7.5px] font-black uppercase tracking-[0.25em] text-gray-500">
          Advertisements
        </span>
      </div>
      <div className="w-full block min-h-[50px] overflow-hidden text-center">
        <AdIns
          slot={slot}
          clientId={clientId}
          adRef={adRef}
          format="rectangle, horizontal"
        />
      </div>
    </div>
  );
};

export const AuctionSummaryInFeedAd = ({
  slot = AD_SLOTS.summaryTeam3,
  className = '',
  label = 'Advertisements'
}) => {
  const clientId = import.meta.env.VITE_ADSENSE_CLIENT_ID || DEFAULT_CLIENT_ID;
  const { adRef, isUnfilled, isAdBlocked } = useAdSenseSlot({
    slot,
    clientId,
    label: 'AuctionSummaryInFeedAd',
  });

  if (!slot || !clientId || isUnfilled) return null;
  if (isAdBlocked) {
    return (
      <div className={`w-full max-w-5xl mx-auto my-3 sm:my-4 ${className}`}>
        <AdBlockedNotice />
      </div>
    );
  }

  return (
    <div className={`w-full max-w-5xl mx-auto my-3 sm:my-4 ${className}`}>
      <div className="mb-2 flex items-center justify-center gap-2">
        <div className="h-px w-8 bg-white/10" />
        <span className="text-[7.5px] sm:text-[8px] font-black uppercase tracking-[0.3em] text-gray-500">{label}</span>
        <div className="h-px w-8 bg-white/10" />
      </div>
      <div className="w-full text-center overflow-hidden rounded-2xl border border-white/5 bg-white/[0.015] p-2.5 sm:p-4 min-h-[120px] flex items-center justify-center">
        <AdIns slot={slot} clientId={clientId} adRef={adRef} />
      </div>
    </div>
  );
};
