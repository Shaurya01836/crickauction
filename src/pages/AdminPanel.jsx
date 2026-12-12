import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useQuota } from '../contexts/QuotaContext';
import { isUserAdmin } from '../lib/adminAuth';
import { db } from '../lib/firestore';
import { fetchAdminAuctions } from '../lib/directoryApi';
import { collection, getDocs, query, orderBy, getCountFromServer } from 'firebase/firestore';
import {
  RefreshCw,
  Lock,
  LogIn,
  ShieldAlert,
  LogOut,
  Home,
  ChevronRight,
} from 'lucide-react';
import { motion } from 'framer-motion';
import PageBackground from '../components/PageBackground';
import useDocumentTitle from '../hooks/useDocumentTitle';
import { IPL_PLAYERS } from '../data/players';

// Admin Components
import OverviewTab from '../components/admin/OverviewTab';
import FeedbacksTab from '../components/admin/FeedbacksTab';
import AuctionsTab from '../components/admin/AuctionsTab';
import PlayersTab from '../components/admin/PlayersTab';
import PlayerDetailModal from '../components/admin/PlayerDetailModal';

const CATEGORIES = [
  { id: 'all', label: 'All Categories' },
  { id: 'general', label: 'General' },
  { id: 'bug', label: 'Bug Report' },
  { id: 'feature', label: 'Feature' },
  { id: 'ui', label: 'UI / UX' },
];

const WORKFLOW_STATUSES = [
  { id: 'all', label: 'All Statuses' },
  { id: 'new', label: 'New' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'resolved', label: 'Resolved' },
];

const FEEDBACKS_PER_PAGE = 8;
const AUCTIONS_PER_PAGE = 8;

// ─── Admin Dashboard Cache (5-minute TTL to reduce Firestore and directory API load) ───
const ADMIN_CACHE_KEY = 'crickauction_admin_cache';
const ADMIN_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

const getCachedAdminData = () => {
  try {
    const raw = sessionStorage.getItem(ADMIN_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.timestamp) return null;
    if (Date.now() - parsed.timestamp > ADMIN_CACHE_TTL) {
      sessionStorage.removeItem(ADMIN_CACHE_KEY);
      return null;
    }
    // Accept directory fields written by the previous dashboard until the cache expires.
    const { supabaseAuctions, supabaseTotalAuctionsCount, supabaseActiveCount, supabaseCompletedCount, ...data } = parsed;
    return {
      ...data,
      directoryAuctions: data.directoryAuctions ?? supabaseAuctions,
      directoryTotalAuctionsCount: data.directoryTotalAuctionsCount ?? supabaseTotalAuctionsCount,
      directoryActiveCount: data.directoryActiveCount ?? supabaseActiveCount,
      directoryCompletedCount: data.directoryCompletedCount ?? supabaseCompletedCount,
    };
  } catch {
    return null;
  }
};

const setCachedAdminData = (payload) => {
  try {
    sessionStorage.setItem(
      ADMIN_CACHE_KEY,
      JSON.stringify({ ...payload, timestamp: payload.timestamp || Date.now() })
    );
  } catch (e) {
    console.warn('[admin] Failed to save session cache:', e);
  }
};

const getRatingBadgeStyle = (rating = 0) => {
  if (rating >= 75) {
    return 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.12)]';
  }
  return 'bg-slate-500/10 border-slate-500/20 text-slate-400';
};

const getRoleBadgeStyle = (role) => {
  switch (role) {
    case 'Batter':
    case 'Batsman':
      return 'bg-blue-500/10 text-blue-400 border-blue-500/20';
    case 'Bowler':
      return 'bg-rose-500/10 text-rose-400 border-rose-500/20';
    case 'All-Rounder':
      return 'bg-purple-500/10 text-purple-400 border-purple-500/20';
    case 'Wicket-Keeper':
      return 'bg-amber-500/10 text-amber-400 border-amber-500/20';
    default:
      return 'bg-gray-500/10 text-gray-400 border-gray-500/20';
  }
};

const getFeedbackCategoryStyle = (category = 'general') => {
  switch (category?.toLowerCase()) {
    case 'bug':
      return {
        badge: 'bg-rose-500/10 text-rose-400 border-rose-500/20',
        dot: 'bg-rose-400',
        label: 'Bug Report'
      };
    case 'feature':
      return {
        badge: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
        dot: 'bg-sky-400',
        label: 'Feature'
      };
    case 'ui':
      return {
        badge: 'bg-purple-500/10 text-purple-400 border-purple-500/20',
        dot: 'bg-purple-400',
        label: 'UI / UX'
      };
    default:
      return {
        badge: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
        dot: 'bg-amber-400',
        label: 'General'
      };
  }
};

const getFeedbackStatusStyle = (status = 'new') => {
  switch (status?.toLowerCase()) {
    case 'resolved':
      return 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400';
    case 'in_progress':
      return 'bg-amber-500/10 border-amber-500/25 text-amber-400';
    default:
      return 'bg-blue-500/10 border-blue-500/25 text-blue-400';
  }
};

const getPlayerKeyStats = (player) => {
  const s = player.stats || {};
  const role = player.role;

  if (role === 'Bowler') {
    return [
      { label: 'Wkts', value: s.wickets ?? '—', accent: 'text-rose-400' },
      { label: 'Econ', value: s.econ ?? '—', accent: 'text-white' },
      { label: 'Avg', value: s.avg ?? '—', accent: 'text-white' },
      { label: 'BBI', value: s.bb ?? '—', accent: 'text-white' },
    ];
  }

  if (role === 'All-Rounder') {
    return [
      { label: 'Runs', value: s.runs ?? '—', accent: 'text-blue-400' },
      { label: 'SR', value: s.sr ?? '—', accent: 'text-white' },
      { label: 'Wkts', value: s.wickets ?? '—', accent: 'text-rose-400' },
      { label: 'Econ', value: s.econ ?? '—', accent: 'text-white' },
    ];
  }

  return [
    { label: 'Runs', value: s.runs ?? '—', accent: 'text-blue-400' },
    { label: 'Avg', value: s.avg ?? '—', accent: 'text-white' },
    { label: 'SR', value: s.sr ?? '—', accent: 'text-amber-300' },
    { label: 'HS', value: s.hs ?? '—', accent: 'text-white' },
  ];
};

const AdminPanel = () => {
  useDocumentTitle('Admin Control Hub | CrickAuction', 'Administrative management panel.', true);
  const { user, loginWithGoogle, logout } = useAuth();
  const { handleFirebaseError } = useQuota();

  const adminEmail = import.meta.env.VITE_ADMIN_EMAIL;
  const isAdmin = useMemo(() => isUserAdmin(user, adminEmail), [user, adminEmail]);

  // Data states
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [isFromCache, setIsFromCache] = useState(false);

  // Firestore Data
  const [feedbacks, setFeedbacks] = useState([]);
  const [firestoreAuctionsCount, setFirestoreAuctionsCount] = useState(0);

  // Directory Data
  const [directoryAuctions, setDirectoryAuctions] = useState([]);
  const [archivedAuctions, setArchivedAuctions] = useState(null);
  const [directoryTotalAuctionsCount, setDirectoryTotalAuctionsCount] = useState(0);
  const [directoryActiveCount, setDirectoryActiveCount] = useState(0);
  const [directoryCompletedCount, setDirectoryCompletedCount] = useState(0);

  // Filters & Tabs
  const { tab } = useParams();
  const [activeTab, setActiveTab] = useState(() => {
    const validTabs = ['overview', 'feedbacks', 'auctions', 'players'];
    const initial = tab?.toLowerCase();
    return initial && validTabs.includes(initial) ? initial : 'overview';
  });

  const [feedbackSearch, setFeedbackSearch] = useState('');
  const [feedbackCategory, setFeedbackCategory] = useState('all');
  const [feedbackStarFilter, setFeedbackStarFilter] = useState(0);
  const [feedbackStatusFilter, setFeedbackStatusFilter] = useState('all');
  const [feedbackPage, setFeedbackPage] = useState(1);
  const [expandedFeedbackIds, setExpandedFeedbackIds] = useState(new Set());

  const [auctionSearch, setAuctionSearch] = useState('');
  const [auctionStatusFilter, setAuctionStatusFilter] = useState('all');
  const [auctionPage, setAuctionPage] = useState(1);

  const [playerSearch, setPlayerSearch] = useState('');
  const [playerRoleFilter, setPlayerRoleFilter] = useState('all');
  const [hideLegends, setHideLegends] = useState(false);
  const [playerSortBy, setPlayerSortBy] = useState('default');
  const [playerPage, setPlayerPage] = useState(1);
  const [selectedPlayer, setSelectedPlayer] = useState(null);

  // Reset pagination on filter changes
  useEffect(() => {
    setFeedbackPage(1);
  }, [feedbackSearch, feedbackCategory, feedbackStarFilter, feedbackStatusFilter]);

  useEffect(() => {
    setAuctionPage(1);
  }, [auctionSearch, auctionStatusFilter]);

  useEffect(() => {
    setPlayerPage(1);
  }, [playerSearch, playerRoleFilter, hideLegends, playerSortBy]);

  // Fetch all admin data (with 5-minute session cache to prevent database load)
  const fetchData = useCallback(async (showRefreshingSpinner = false) => {
    // If not a manual refresh, use cached data if fresh (<= 5 min)
    if (!showRefreshingSpinner) {
      const cached = getCachedAdminData();
      if (cached) {
        setFeedbacks(cached.feedbacks || []);
        setFirestoreAuctionsCount(cached.firestoreAuctionsCount || 0);
        setDirectoryAuctions(cached.directoryAuctions || []);
        setDirectoryTotalAuctionsCount(cached.directoryTotalAuctionsCount || 0);
        setDirectoryActiveCount(cached.directoryActiveCount || 0);
        setDirectoryCompletedCount(cached.directoryCompletedCount || 0);
        setLastUpdated(new Date(cached.timestamp));
        setIsFromCache(true);
        setLoading(false);
        return;
      }
    }

    if (showRefreshingSpinner) setRefreshing(true);
    else setLoading(true);
    setIsFromCache(false);
    setError(null);

    try {
      // 1. Fetch Firestore Feedbacks & auto-heal legacy 0-star ratings to 1
      const firestorePromises = (async () => {
        let fbList = [];
        try {
          const fbQuery = query(collection(db, 'feedbacks'), orderBy('createdAt', 'desc'));
          const fbSnap = await getDocs(fbQuery);
          fbList = fbSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        } catch {
          // orderBy may fail when the index is missing; fall back to an
          // unordered read so feedback still loads.
          const fbSnap = await getDocs(collection(db, 'feedbacks'));
          fbList = fbSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        }

        // Normalize 0/unrated feedbacks to 1 in local state only (read-only console)
        fbList = fbList.map((f) => {
          const r = Number(f.rating);
          return isNaN(r) || r < 1 ? { ...f, rating: 1 } : f;
        });

        let fsCount = 0;
        try {
          const countSnap = await getCountFromServer(collection(db, 'auctions'));
          fsCount = countSnap.data().count;
        } catch {
          try {
            const fsAuctionsSnap = await getDocs(collection(db, 'auctions'));
            fsCount = fsAuctionsSnap.size;
          } catch (e) {
            console.warn('Could not count firestore auctions:', e);
          }
        }

        return { fbList, fsCount };
      })();

      // 2. Fetch Directory Auctions with Exact Counts
      const directoryPromises = (async () => {
        try {
          const res = await fetchAdminAuctions();
          return {
            auctions: res.auctions || [],
            totalCount: res.totalCount || 0,
            activeCount: res.activeCount || 0,
            completedCount: res.completedCount || 0,
          };
        } catch (dErr) {
          console.warn('Directory fetch error:', dErr);
          return {
            auctions: [],
            totalCount: 0,
            activeCount: 0,
            completedCount: 0,
          };
        }
      })();

      const [fsRes, directoryResult] = await Promise.all([firestorePromises, directoryPromises]);

      setFeedbacks(fsRes.fbList);
      setFirestoreAuctionsCount(fsRes.fsCount);

      setDirectoryAuctions(directoryResult.auctions);
      setDirectoryTotalAuctionsCount(directoryResult.totalCount);
      setDirectoryActiveCount(directoryResult.activeCount);
      setDirectoryCompletedCount(directoryResult.completedCount);

      const now = new Date();
      setLastUpdated(now);

      // Cache the result for this session
      setCachedAdminData({
        feedbacks: fsRes.fbList,
        firestoreAuctionsCount: fsRes.fsCount,
        directoryAuctions: directoryResult.auctions,
        directoryTotalAuctionsCount: directoryResult.totalCount,
        directoryActiveCount: directoryResult.activeCount,
        directoryCompletedCount: directoryResult.completedCount,
        timestamp: now.getTime(),
      });
    } catch (err) {
      console.error('Error fetching admin data:', err);
      handleFirebaseError(err);
      setError('Failed to load dashboard data. Please check connection and permissions.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) {
      fetchData();
    }
  }, [isAdmin, fetchData]);

  // Derived Stats
  const stats = useMemo(() => {
    const totalFeedbacks = feedbacks.length;

    // Accurately parse ratings (handling numbers, numeric strings, and alternatives like stars)
    const validRatings = feedbacks
      .map((f) => {
        const val = f.rating !== undefined && f.rating !== null ? f.rating : f.stars;
        const num = Number(val);
        return !isNaN(num) && num > 0 ? num : null;
      })
      .filter((r) => r !== null);

    const ratedCount = validRatings.length;
    const avgRating =
      ratedCount > 0
        ? (validRatings.reduce((sum, r) => sum + r, 0) / ratedCount).toFixed(1)
        : '0.0';

    const starCounts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    feedbacks.forEach((f) => {
      const val = f.rating !== undefined && f.rating !== null ? f.rating : f.stars;
      const num = Number(val);
      if (!isNaN(num) && num > 0) {
        const rounded = Math.min(5, Math.max(1, Math.round(num)));
        if (starCounts[rounded] !== undefined) {
          starCounts[rounded]++;
        }
      }
    });

    const categoryCounts = { general: 0, bug: 0, feature: 0, ui: 0 };
    feedbacks.forEach((f) => {
      const c = (f.category || 'general').toLowerCase();
      if (categoryCounts[c] !== undefined) categoryCounts[c]++;
      else categoryCounts.general++;
    });

    return {
      totalFeedbacks,
      ratedCount,
      avgRating,
      starCounts,
      categoryCounts,
      totalFirestoreAuctions: firestoreAuctionsCount,
      totalDirectoryAuctions: directoryTotalAuctionsCount || directoryAuctions.length,
      activeDirectoryAuctions: directoryActiveCount,
      completedDirectoryAuctions: directoryCompletedCount,
    };
  }, [feedbacks, firestoreAuctionsCount, directoryAuctions.length, directoryTotalAuctionsCount, directoryActiveCount, directoryCompletedCount]);

  // Filtered Feedbacks
  const filteredFeedbacks = useMemo(() => {
    return feedbacks.filter((f) => {
      const matchesSearch =
        !feedbackSearch.trim() ||
        (f.email && f.email.toLowerCase().includes(feedbackSearch.toLowerCase())) ||
        (f.feedback && f.feedback.toLowerCase().includes(feedbackSearch.toLowerCase())) ||
        (f.adminNote && f.adminNote.toLowerCase().includes(feedbackSearch.toLowerCase()));

      const matchesCategory = feedbackCategory === 'all' || f.category === feedbackCategory;

      const matchesStar =
        feedbackStarFilter === 0 || Math.round(Number(f.rating) || 0) === feedbackStarFilter;

      const matchesWorkflowStatus =
        feedbackStatusFilter === 'all'
          ? true
          : (f.status || 'new') === feedbackStatusFilter;

      return matchesSearch && matchesCategory && matchesStar && matchesWorkflowStatus;
    });
  }, [feedbacks, feedbackSearch, feedbackCategory, feedbackStarFilter, feedbackStatusFilter]);

  // Paginated Feedbacks
  const totalFeedbackPages = Math.max(1, Math.ceil(filteredFeedbacks.length / FEEDBACKS_PER_PAGE));
  const paginatedFeedbacks = useMemo(() => {
    const start = (feedbackPage - 1) * FEEDBACKS_PER_PAGE;
    return filteredFeedbacks.slice(start, start + FEEDBACKS_PER_PAGE);
  }, [filteredFeedbacks, feedbackPage]);

  useEffect(() => {
    if (feedbackPage > totalFeedbackPages && totalFeedbackPages > 0) {
      setFeedbackPage(totalFeedbackPages);
    }
  }, [totalFeedbackPages, feedbackPage]);

  useEffect(() => {
    if (!isAdmin || auctionStatusFilter !== 'archived' || archivedAuctions !== null) return;
    let cancelled = false;
    void fetchAdminAuctions(true).then(result => {
      if (cancelled) return;
      if (result.error) setError('Could not load archived auctions.');
      else setArchivedAuctions(result.auctions);
    });
    return () => { cancelled = true; };
  }, [isAdmin, auctionStatusFilter, archivedAuctions]);

  // Filtered Directory Auctions
  const filteredAuctions = useMemo(() => {
    const source = auctionStatusFilter === 'archived' ? archivedAuctions ?? [] : directoryAuctions;
    return source.filter((a) => {
      const matchesSearch =
        !auctionSearch.trim() ||
        (a.title && a.title.toLowerCase().includes(auctionSearch.toLowerCase())) ||
        (a.room_code && a.room_code.toLowerCase().includes(auctionSearch.toLowerCase())) ||
        (a.id && a.id.toLowerCase().includes(auctionSearch.toLowerCase()));

      const matchesStatus =
        auctionStatusFilter === 'all' || (a.status || 'active') === auctionStatusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [directoryAuctions, archivedAuctions, auctionSearch, auctionStatusFilter]);

  // Paginated Auctions
  const totalAuctionPages = Math.max(1, Math.ceil(filteredAuctions.length / AUCTIONS_PER_PAGE));
  const paginatedAuctions = useMemo(() => {
    const start = (auctionPage - 1) * AUCTIONS_PER_PAGE;
    return filteredAuctions.slice(start, start + AUCTIONS_PER_PAGE);
  }, [filteredAuctions, auctionPage]);

  useEffect(() => {
    if (auctionPage > totalAuctionPages && totalAuctionPages > 0) {
      setAuctionPage(totalAuctionPages);
    }
  }, [totalAuctionPages, auctionPage]);

  const formatDate = (ts) => {
    if (!ts) return 'N/A';
    try {
      if (ts.toDate) return ts.toDate().toLocaleString();
      if (ts.seconds) return new Date(ts.seconds * 1000).toLocaleString();
      return new Date(ts).toLocaleString();
    } catch {
      // Unknown timestamp shape; show a stable string fallback.
      return String(ts);
    }
  };

  // ─── Render Authentication Lock Screen if Not Admin ───
  if (!user) {
    return (
      <div className="relative min-h-screen bg-transparent flex flex-col font-sans text-white overflow-x-clip items-center justify-center p-4 sm:p-6 selection:bg-white/20 selection:text-white">
        <PageBackground />
        <div className="fixed top-1/4 right-1/4 w-80 sm:w-96 h-80 sm:h-96 bg-white/[0.02] blur-[120px] rounded-full pointer-events-none z-0" />
        <div className="fixed bottom-10 left-1/4 w-80 sm:w-96 h-80 sm:h-96 bg-slate-500/[0.02] blur-[120px] rounded-full pointer-events-none z-0" />

        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="relative max-w-sm sm:max-w-md w-full bg-[#0c0d10] border border-white/10 rounded-[1.75rem] sm:rounded-[2.5rem] p-6 sm:p-10 text-center shadow-[0_24px_60px_-15px_rgba(0,0,0,0.85)] backdrop-blur-xl z-10"
        >
          <div className="w-14 sm:w-16 h-14 sm:h-16 mx-auto rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-white mb-5 sm:mb-6 shadow-[0_4px_20px_rgba(255,255,255,0.05)]">
            <Lock className="w-7 sm:w-8 h-7 sm:h-8 text-slate-300" />
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.04] border border-white/10 font-pixel text-[9px] sm:text-[10px] tracking-widest text-slate-300 uppercase mb-3">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
            <span>AUTHENTICATION</span>
          </div>

          <h2 className="font-pixel text-lg sm:text-2xl uppercase tracking-tight text-white mb-2">
            ADMIN PORTAL ACCESS
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 font-normal leading-relaxed mb-6 sm:mb-8">
            Authentication required to access the CrickAuction system management dashboard.
          </p>

          <button
            onClick={loginWithGoogle}
            className="w-full py-3.5 px-5 sm:px-6 rounded-2xl bg-white text-black hover:bg-slate-200 font-bold uppercase tracking-wider text-xs active:scale-[0.98] transition-all shadow-[0_10px_30px_rgba(255,255,255,0.08)] flex items-center justify-center gap-3 cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign In with Google</span>
          </button>

          <div className="mt-5 sm:mt-6 pt-5 sm:pt-6 border-t border-white/5">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white uppercase tracking-wider transition-colors"
            >
              ← Back to Landing Page
            </Link>
          </div>
        </motion.div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="relative min-h-screen bg-transparent flex flex-col font-sans text-white overflow-x-clip items-center justify-center p-4 sm:p-6 selection:bg-white/20 selection:text-white">
        <PageBackground />
        <div className="fixed top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-80 sm:w-96 h-80 sm:h-96 bg-rose-500/[0.03] blur-[150px] rounded-full pointer-events-none z-0" />

        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="relative max-w-sm sm:max-w-md w-full bg-[#0c0d10] border border-rose-500/20 rounded-[1.75rem] sm:rounded-[2.5rem] p-6 sm:p-10 text-center shadow-[0_24px_60px_-15px_rgba(0,0,0,0.85)] backdrop-blur-xl z-10"
        >
          <div className="w-14 sm:w-16 h-14 sm:h-16 mx-auto rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-400 mb-5 sm:mb-6">
            <ShieldAlert className="w-7 sm:w-8 h-7 sm:h-8" />
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-500/10 border border-rose-500/20 font-pixel text-[9px] sm:text-[10px] tracking-widest text-rose-400 uppercase mb-3">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
            <span>403 FORBIDDEN</span>
          </div>

          <h2 className="font-pixel text-lg sm:text-2xl uppercase tracking-tight text-white mb-2">
            ACCESS DENIED
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 font-normal leading-relaxed mb-6">
            Logged in as <span className="text-white font-semibold">{user.email}</span>. You do not have permission to view or manage the administrator control hub.
          </p>

          <div className="space-y-3">
            <button
              onClick={logout}
              className="w-full py-3 px-4 rounded-xl bg-white/5 border border-white/10 text-white font-bold uppercase tracking-wider text-xs hover:bg-white/10 active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" /> Switch Account / Logout
            </button>
            <Link
              to="/"
              className="block w-full py-3 px-4 rounded-xl bg-white text-black hover:bg-slate-200 font-bold uppercase tracking-wider text-xs active:scale-[0.98] transition-all text-center shadow-[0_10px_30px_rgba(255,255,255,0.08)]"
            >
              Return to Landing Page
            </Link>
          </div>
        </motion.div>
      </div>
    );
  }

  // ─── Admin Dashboard Interface ───
  return (
    <div className="relative min-h-screen bg-transparent flex flex-col font-sans text-white overflow-x-clip selection:bg-white/20 selection:text-white">
      <PageBackground />

      {/* Atmospheric depth blurs (no orange/colored halos) */}
      <div className="fixed top-0 right-1/4 w-80 sm:w-96 h-80 sm:h-96 bg-white/[0.02] blur-[120px] rounded-full pointer-events-none z-0" />
      <div className="fixed bottom-0 left-1/4 w-80 sm:w-96 h-80 sm:h-96 bg-slate-500/[0.02] blur-[120px] rounded-full pointer-events-none z-0" />

      {/* Top Header Bar (matches AboutUs / AuctionStats) */}
      <header className="sticky top-0 z-50 flex h-14 items-center justify-between border-b border-white/10 bg-black/70 px-4 backdrop-blur-md sm:px-6 lg:px-8">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-medium tracking-wide">
          <Link to="/" className="flex min-h-11 items-center gap-1.5 text-gray-400 transition-colors hover:text-white">
            <Home size={14} aria-hidden="true" />
            <span>Home</span>
          </Link>
          <ChevronRight size={14} className="text-gray-600" aria-hidden="true" />
          <span aria-current="page" className="text-white">Admin Panel</span>
        </nav>

        <button
          onClick={() => fetchData(true)}
          disabled={refreshing}
          className="p-2 sm:px-3 sm:py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold uppercase tracking-wider text-slate-300 hover:text-white transition-all cursor-pointer disabled:opacity-50 flex items-center gap-2 active:scale-[0.98]"
          title="Refresh Data"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-white' : ''}`} />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      </header>

      {/* Main Content Area (LandingPage Hero & Community Section Style) */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 py-5 sm:py-8 z-10 space-y-6">
        {/* Error Alert */}
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-rose-500/10 border border-rose-500/20 p-3.5 sm:p-4 rounded-2xl flex items-center justify-between text-rose-400 text-xs font-semibold uppercase tracking-wider"
          >
            <span>{error}</span>
            <button onClick={() => setError(null)} className="hover:text-white p-1">✕</button>
          </motion.div>
        )}

        {/* Hero Console Card */}
        <section className="rounded-[1.75rem] sm:rounded-[2.2rem] border border-white/10 bg-[#0c0d10] p-5 sm:p-7 shadow-[0_24px_60px_-15px_rgba(0,0,0,0.85)] space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-3 py-1 font-pixel text-[9px] uppercase tracking-widest text-emerald-200">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
                Read-Only Console
              </div>
              <h1 className="mt-3 font-pixel text-2xl sm:text-3xl uppercase tracking-tight text-white">
                Admin <span className="text-emerald-200">overview</span>
              </h1>
              <p className="mt-1.5 text-xs sm:text-sm text-slate-400">
                Monitor live directory rooms, user feedback, and player database records.
              </p>
            </div>

            {lastUpdated && (
              <div className="flex items-center gap-2 self-start sm:self-end rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                <span>Updated {lastUpdated.toLocaleTimeString()}</span>
                {isFromCache && (
                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] text-slate-300 normal-case tracking-normal">
                    cached
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
            <div className="rounded-2xl border border-white/10 bg-black/40 p-3.5 sm:p-4">
              <span className="font-pixel text-[9px] uppercase tracking-wider text-slate-400 block">
                Firestore Rooms
              </span>
              <div className="mt-1.5 font-pixel text-xl sm:text-2xl text-white tabular-nums">
                {loading ? <span className="animate-pulse text-gray-600">---</span> : stats.totalFirestoreAuctions}
              </div>
              <p className="mt-1 text-[10px] text-slate-500">Legacy Room Docs</p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/40 p-3.5 sm:p-4">
              <span className="font-pixel text-[9px] uppercase tracking-wider text-slate-400 block">
                Directory Auctions
              </span>
              <div className="mt-1.5 font-pixel text-xl sm:text-2xl text-white tabular-nums">
                {loading ? <span className="animate-pulse text-gray-600">---</span> : stats.totalDirectoryAuctions}
              </div>
              <p className="mt-1 text-[10px] text-slate-500">
                {stats.activeDirectoryAuctions} Active · {stats.completedDirectoryAuctions} Done
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/40 p-3.5 sm:p-4">
              <span className="font-pixel text-[9px] uppercase tracking-wider text-slate-400 block">
                User Feedbacks
              </span>
              <div className="mt-1.5 font-pixel text-xl sm:text-2xl text-white tabular-nums">
                {loading ? <span className="animate-pulse text-gray-600">---</span> : stats.totalFeedbacks}
              </div>
              <p className="mt-1 text-[10px] text-slate-500">Firestore Records</p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/40 p-3.5 sm:p-4">
              <span className="font-pixel text-[9px] uppercase tracking-wider text-slate-400 block">
                Avg Rating
              </span>
              <div className="mt-1.5 font-pixel text-xl sm:text-2xl text-white tabular-nums flex items-baseline gap-1.5">
                {loading ? <span className="animate-pulse text-gray-600">---</span> : stats.avgRating}
                <span className="font-sans text-xs font-normal text-slate-400">/ 5.0</span>
              </div>
              <p className="mt-1 text-[10px] text-slate-500">Satisfaction Score</p>
            </div>
          </div>
        </section>

        {/* Segmented Tab Bar (CommunitySection Style) */}
        <div role="group" aria-label="Admin sections" className="flex rounded-2xl border border-white/10 bg-[#0c0d10] p-1.5 overflow-x-auto no-scrollbar gap-1">
          {[
            { id: 'overview', label: 'Overview' },
            { id: 'feedbacks', label: `Feedbacks (${feedbacks.length})` },
            { id: 'auctions', label: 'Auctions' },
            { id: 'players', label: `Players (${IPL_PLAYERS.length})` },
          ].map((tabItem) => {
            const isActive = activeTab === tabItem.id;
            return (
              <button
                key={tabItem.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => setActiveTab(tabItem.id)}
                className={`flex-1 min-w-[100px] min-h-10 cursor-pointer rounded-xl px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-emerald-300/10 text-emerald-200 border border-emerald-400/20'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                {tabItem.label}
              </button>
            );
          })}
        </div>

        {/* Tab 1: Overview Tab */}
        {activeTab === 'overview' && (
          <OverviewTab
            stats={stats}
            feedbacks={feedbacks}
            formatDate={formatDate}
            onViewAllFeedbacks={() => setActiveTab('feedbacks')}
          />
        )}

        {/* Tab 2: Feedbacks Management Tab */}
        {activeTab === 'feedbacks' && (
          <FeedbacksTab
            feedbacks={feedbacks}
            filteredFeedbacks={filteredFeedbacks}
            paginatedFeedbacks={paginatedFeedbacks}
            feedbackSearch={feedbackSearch}
            setFeedbackSearch={setFeedbackSearch}
            feedbackStatusFilter={feedbackStatusFilter}
            setFeedbackStatusFilter={setFeedbackStatusFilter}
            feedbackCategory={feedbackCategory}
            setFeedbackCategory={setFeedbackCategory}
            feedbackStarFilter={feedbackStarFilter}
            setFeedbackStarFilter={setFeedbackStarFilter}
            feedbackPage={feedbackPage}
            setFeedbackPage={setFeedbackPage}
            totalFeedbackPages={totalFeedbackPages}
            feedbacksPerPage={FEEDBACKS_PER_PAGE}
            expandedFeedbackIds={expandedFeedbackIds}
            setExpandedFeedbackIds={setExpandedFeedbackIds}
            formatDate={formatDate}
            categories={CATEGORIES}
            workflowStatuses={WORKFLOW_STATUSES}
            getFeedbackCategoryStyle={getFeedbackCategoryStyle}
            getFeedbackStatusStyle={getFeedbackStatusStyle}
          />
        )}

        {/* Tab 3: Auction Directory */}
        {activeTab === 'auctions' && (
          <AuctionsTab
            filteredAuctions={filteredAuctions}
            paginatedAuctions={paginatedAuctions}
            auctionSearch={auctionSearch}
            setAuctionSearch={setAuctionSearch}
            auctionStatusFilter={auctionStatusFilter}
            setAuctionStatusFilter={setAuctionStatusFilter}
            auctionPage={auctionPage}
            setAuctionPage={setAuctionPage}
            totalAuctionPages={totalAuctionPages}
            auctionsPerPage={AUCTIONS_PER_PAGE}
          />
        )}

        {/* Tab 4: Players Tab */}
        {activeTab === 'players' && (
          <PlayersTab
            allPlayers={IPL_PLAYERS}
            playerSearch={playerSearch}
            setPlayerSearch={setPlayerSearch}
            playerRoleFilter={playerRoleFilter}
            setPlayerRoleFilter={setPlayerRoleFilter}
            hideLegends={hideLegends}
            setHideLegends={setHideLegends}
            playerSortBy={playerSortBy}
            setPlayerSortBy={setPlayerSortBy}
            playerPage={playerPage}
            setPlayerPage={setPlayerPage}
            setSelectedPlayer={setSelectedPlayer}
            getRatingBadgeStyle={getRatingBadgeStyle}
            getPlayerKeyStats={getPlayerKeyStats}
          />
        )}
      </main>

      {/* Selected Player Detailed Profile Modal */}
      <PlayerDetailModal
        player={selectedPlayer}
        onClose={() => setSelectedPlayer(null)}
        getRoleBadgeStyle={getRoleBadgeStyle}
        getRatingBadgeStyle={getRatingBadgeStyle}
      />
    </div>
  );
};

export default AdminPanel;
