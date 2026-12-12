import React, { useState, useEffect } from 'react';
import { IPL_PLAYERS } from '../data/players';
import { HUNDRED_PLAYERS } from '../data/hundredPlayers';
import { TEAMS, HUNDRED_TEAMS } from '../data/teams';
import { formatPurse } from '../lib/auctionDisplay';
import { motion, AnimatePresence } from 'framer-motion';
import { SingleAdUnit } from './AdSlot';

const DEFAULT_CLIENT_ID = 'ca-pub-2952599241278941';
const DEFAULT_ACTIVITY_FEED_SLOT = '2911895830';


const getShortName = (name) => {
  const parts = name.split(' ');
  if (parts.length > 1) {
    // e.g. "Jasprit Bumrah" -> "J. Bumrah"
    return `${parts[0][0]}. ${parts.slice(1).join(' ')}`;
  }
  return name;
};

const generateMockNotification = (existingIds = new Set()) => {
  const isHundred = Math.random() < 0.35;
  const playerPool = isHundred ? HUNDRED_PLAYERS : IPL_PLAYERS;
  const teamPool = isHundred ? HUNDRED_TEAMS : TEAMS;

  // 1. Pick a random player
  let player = playerPool[Math.floor(Math.random() * playerPool.length)];
  let attempts = 0;
  while (existingIds.has(player.id) && attempts < 5) {
    player = playerPool[Math.floor(Math.random() * playerPool.length)];
    attempts++;
  }

  // 2. Pick a random team
  const team = teamPool[Math.floor(Math.random() * teamPool.length)];

  // 3. Generate realistic pricing
  const base = player.basePrice || (isHundred ? 0.05 : 2.0);
  let multiplier = 1.0;
  if (isHundred) {
    multiplier = 1.1 + Math.random() * 2.5;
  } else if (base >= 2.0) {
    multiplier = 1.2 + Math.random() * 8.8; // up to 20 Cr
  } else {
    multiplier = 1.0 + Math.random() * 4.0; // up to 5-10 Cr
  }
  const finalPrice = parseFloat((base * multiplier).toFixed(2));

  return {
    id: Math.random().toString(36).substring(2, 9),
    player,
    team,
    price: finalPrice,
    mode: isHundred ? 'hundred' : 'mega',
  };
};

export default function AuctionActivityFeed({ stats = null }) {
  const [notifications, setNotifications] = useState([]);

  const liveRooms = stats?.activeCount;

  const clientId = import.meta.env.VITE_ADSENSE_CLIENT_ID || DEFAULT_CLIENT_ID;
  const adSlot =
    import.meta.env.VITE_ADSENSE_ACTIVITY_FEED_SLOT ||
    import.meta.env.VITE_ADSENSE_SIDEBAR_ACTIVITY_SLOT ||
    import.meta.env.VITE_ADSENSE_LANDING_SLOT_2 ||
    DEFAULT_ACTIVITY_FEED_SLOT;

  // Initialize with 8 historical notifications to fill the height
  useEffect(() => {
    const initial = [];
    const usedIds = new Set();
    for (let i = 0; i < 8; i++) {
      const mock = generateMockNotification(usedIds);
      usedIds.add(mock.player.id);
      initial.push(mock);
    }
    setNotifications(initial);
  }, []);

  // Dynamic timeout to push a new notification at variable intervals (2s to 10s)
  useEffect(() => {
    let timeoutId;

    const pushNotification = () => {
      setNotifications(prev => {
        const usedIds = new Set(prev.map(n => n.player.id));
        const newNotification = generateMockNotification(usedIds);
        // Add to top, keep maximum 9 notifications in memory
        return [newNotification, ...prev.slice(0, 8)];
      });

      // Generate a random delay between 2000ms (2s) and 10000ms (10s)
      const randomDelay = Math.floor(Math.random() * 8000) + 2000;
      timeoutId = setTimeout(pushNotification, randomDelay);
    };

    // Schedule the first mock notification
    const initialDelay = Math.floor(Math.random() * 8000) + 2000;
    timeoutId = setTimeout(pushNotification, initialDelay);

    return () => clearTimeout(timeoutId);
  }, []);

  return (
    <>
      {Number.isInteger(liveRooms) && (
        <div className="relative mb-5 flex items-center gap-3 overflow-hidden rounded-2xl border border-emerald-200/15 bg-gradient-to-r from-[#102b26] to-[#103b32] px-4 py-5 sm:px-5 sm:py-7">
          <div aria-hidden="true" className="absolute -right-3 top-1/2 grid size-32 -translate-y-1/2 rotate-[28deg] place-items-center rounded-full border border-emerald-100/25 bg-[repeating-linear-gradient(90deg,#ffffff06_0_12px,transparent_12px_24px)] sm:size-40">
            <div className="grid h-3/4 w-1/2 place-items-center rounded-full border border-dashed border-emerald-100/30">
              <div className="h-3/5 w-4 border-y-2 border-white/70 bg-amber-100/30 ring-1 ring-white/20" />
            </div>
          </div>
          <div className="relative">
            <h2 className="flex items-center gap-2 text-xs font-semibold text-emerald-100">
              <span className="size-2 rounded-full bg-emerald-300 shadow-[0_0_10px_#6ee7b7]" />
              Live auctions
            </h2>
            <p className="mt-2 font-pixel text-3xl leading-none tabular-nums sm:text-4xl">{liveRooms.toLocaleString('en-IN')}</p>
          </div>
        </div>
      )}
      <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400">Sample signings</h2>

      {/* Compact Single-line Signings List */}
      <div className="h-[110px] md:h-[155px] overflow-hidden relative flex flex-col gap-1.5">
        <AnimatePresence initial={false}>
          {notifications.map((notif) => (
            <motion.div
              key={notif.id}
              layout
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{
                type: 'spring',
                stiffness: 400,
                damping: 30,
                opacity: { duration: 0.12 },
                height: { type: 'spring', stiffness: 400, damping: 30 },
                layout: { type: 'spring', stiffness: 400, damping: 30 }
              }}
              className="w-full flex-shrink-0 overflow-hidden"
            >
              <div className="border-b border-white/[0.03] pb-1.5">
                <div className="flex items-center justify-between gap-3 text-xs font-bold py-1 px-0.5 rounded-md hover:bg-white/[0.02] transition-colors group">
                  {/* Left Column: Franchise + Action + Player Short Name */}
                  <div className="flex items-center gap-2 min-w-0">
                    <img 
                      src={notif.team.logo} 
                      alt={notif.team.id} 
                      decoding="async"
                      loading="lazy"
                      className="size-5 object-contain flex-shrink-0 group-hover:scale-105 transition-transform" 
                    />
                    <div className="truncate text-gray-400">
                      <span className="text-white font-black uppercase tracking-wider">{notif.team.id}</span>
                      <span className="mx-1 text-gray-600 font-medium">signed</span>
                      <span className="text-white font-bold tracking-wide">{getShortName(notif.player.name)}</span>
                    </div>
                  </div>

                  {/* Right Column: Price */}
                  <div className="text-right flex-shrink-0 text-emerald-200 font-bold tabular-nums transition-colors">
                    {formatPurse(notif.price, notif.mode)}
                  </div>
                </div>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Divider between Signings and Sponsored Ad (Desktop/Laptop only) */}
      <div className="hidden sm:block w-full h-px bg-white/10 my-2.5 sm:my-3" />

      {/* Bottom Half: Sponsored Display Ad (Desktop/Laptop only) */}
      <div className="hidden sm:flex flex-col flex-1 min-h-0 pt-0.5">
        <div className="flex items-center justify-between mb-1.5 px-0.5">
          <span className="text-[9px] font-pixel uppercase tracking-widest text-gray-500">
            Sponsored Link
          </span>
        </div>
        <SingleAdUnit slot={adSlot} clientId={clientId} />
      </div>
    </>
  );
}
