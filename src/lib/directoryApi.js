/**
 * Directory & History Client API (Cloudflare D1 + Worker)
 * High-performance, low-cost client with multi-tier storage caching
 * and resilient degradation under Cloudflare rate limits.
 */

import { auth } from './firebase.js';

const rawEnv =
  typeof import.meta !== 'undefined' && import.meta.env
    ? import.meta.env
    : typeof process !== 'undefined' && process.env
    ? process.env
    : {};

const API_BASE_URL = (rawEnv.VITE_DIRECTORY_API_URL || '').replace(/\/+$/, '');

export function fetchAuctionStats(signal) {
  return request('/api/auction-stats', { signal });
}

function validLeagueMember(member) {
  return typeof member?.name === 'string' && typeof member.code === 'string' &&
    member.scores && typeof member.scores === 'object' && !Array.isArray(member.scores) &&
    Object.values(member.scores).every(Number.isSafeInteger);
}

const KEEPALIVE_MAX_BYTES = 16384;

export async function leagueRequest(path, body, signal, options = {}) {
  const leaderboard = path.startsWith('top?');
  const headers = leaderboard ? {} : await signedInHeaders();
  const timeout = AbortSignal.timeout?.(body?.action === 'answer' ? 4000 : 15000);
  const serialized = body ? JSON.stringify(body) : undefined;
  const keepalive = Boolean(
    options?.keepalive &&
    (!serialized || new TextEncoder().encode(serialized).length <= KEEPALIVE_MAX_BYTES)
  );
  const sent = performance.now();
  const result = await request('/api/league/' + path, {
    headers,
    ...(keepalive && { keepalive: true }),
    ...(serialized && { method: 'POST', body: serialized }),
    signal: keepalive
      ? timeout
      : (signal && timeout && AbortSignal.any ? AbortSignal.any([signal, timeout]) : signal || timeout),
  });
  if (leaderboard && (!Array.isArray(result) || !result.every(row =>
    typeof row?.name === 'string' && Number.isSafeInteger(row.best) && (row.photo == null || typeof row.photo === 'string')))) {
    throw new Error('Rankings unavailable. Try again later.');
  }
  if (path === 'me' && body?.action !== 'sync' && result !== null && (!validLeagueMember(result) ||
      !Array.isArray(result.friends) || !result.friends.every(validLeagueMember))) {
    throw new Error('Could not load your ranked profile. Please refresh.');
  }
  if (path.startsWith('play?')) {
    if (body?.action === 'session') {
      if (typeof result?.sessionId !== 'string' || typeof result?.seed !== 'string') {
        throw new Error('Could not start your game session. Please try again.');
      }
    } else if (body?.action === 'replay') {
      if (!Number.isSafeInteger(result?.best) || !Number.isSafeInteger(result?.verifiedStreak)) {
        throw new Error('Could not verify your score. Please try again.');
      }
    } else {
      if (!result?.turn) throw new Error('Unable to confirm your turn. Check the saved run.');
      if (result.question?.deadline) {
        // Reserve travel time for both the question and the answer, excluding server work.
        const received = performance.now();
        // After an early timeout check, wait the full remaining interval before checking again.
        const travel = body?.pick === null ? 0 : Math.max(0, received - sent - (result.now - result.receivedAt));
        result.end = received + result.question.deadline - result.now - travel;
      }
    }
  }
  return result;
}

// ─── Multi-Tier Storage Cache Helpers ───
function readStorageCache(storage, key, ttlMs) {
  try {
    if (typeof window === 'undefined' || !storage) return null;
    const raw = storage.getItem(key);
    if (!raw) return null;
    const item = JSON.parse(raw);
    if (Date.now() - item.ts < ttlMs) {
      return item.data;
    }
  } catch {}
  return null;
}

function writeStorageCache(storage, key, data) {
  try {
    if (typeof window === 'undefined' || !storage) return;
    storage.setItem(key, JSON.stringify({ data, ts: Date.now() }));
  } catch {}
}

function removeStorageCache(storage, key) {
  try {
    if (typeof window === 'undefined' || !storage) return;
    storage.removeItem(key);
  } catch {}
}

async function request(endpoint, options = {}) {
  const url = `${API_BASE_URL}${endpoint}`;
  const isGet = !options.method || options.method.toUpperCase() === 'GET';

  let response;
  try {
    response = await fetch(url, {
      ...options,
      headers: {
        ...(isGet ? {} : { 'Content-Type': 'application/json' }),
        ...(options.headers || {}),
      },
    });
  } catch (netErr) {
    const error = new Error('Network offline or directory service unavailable');
    error.status = 0;
    error.isNetwork = true;
    throw error;
  }

  // Gracefully handle non-JSON responses (e.g. Cloudflare 429/1015/503 HTML rate limit pages)
  let body = {};
  try {
    body = await response.json();
  } catch {
    body = {
      error:
        response.status === 429
          ? 'Directory service rate limit reached. Using offline fallback.'
          : `Directory API status ${response.status}`,
    };
  }

  if (!response.ok) {
    const error = new Error(body.error || `Directory API error: ${response.status}`);
    error.status = response.status;
    error.code = body.code || response.status;
    throw error;
  }

  return body;
}

const PUBLIC_ROOMS_TTL_MS = 20 * 1000; // 20s in-session cache
const PUBLIC_ROOMS_KEY = 'crickauction_cache_public_rooms';
const PLATFORM_STATS_TTL_MS = 30 * 1000;
const PLATFORM_STATS_KEY = 'crickauction_cache_live_auction_count';

/**
 * Get live public rooms & active count in one flight.
 * Edge-cached on Cloudflare + 20s in sessionStorage.
 */
export async function getPublicRooms(force = false) {
  if (!force) {
    const cached = readStorageCache(
      typeof sessionStorage !== 'undefined' ? sessionStorage : null,
      PUBLIC_ROOMS_KEY,
      PUBLIC_ROOMS_TTL_MS,
    );
    if (cached) return cached;
  }
  try {
    const res = await request('/api/public-rooms');
    const rooms = res.data || [];
    writeStorageCache(
      typeof sessionStorage !== 'undefined' ? sessionStorage : null,
      PUBLIC_ROOMS_KEY,
      rooms,
    );

    // If activeCount is returned in consolidated response, update stats cache too!
    if (Number.isInteger(res.activeCount)) {
      writeStorageCache(
        typeof sessionStorage !== 'undefined' ? sessionStorage : null,
        PLATFORM_STATS_KEY,
        { activeCount: res.activeCount },
      );
    }
    return rooms;
  } catch (err) {
    console.warn('[directoryApi] Failed to fetch public rooms', err);
    const fallback = readStorageCache(
      typeof sessionStorage !== 'undefined' ? sessionStorage : null,
      PUBLIC_ROOMS_KEY,
      Infinity,
    );
    return fallback || [];
  }
}

/**
 * Lightweight platform stats.
 * Reuses the in-session count from getPublicRooms or queries /api/stats.
 */
export async function fetchPlatformStats(force = false) {
  if (!force) {
    const cached = readStorageCache(
      typeof sessionStorage !== 'undefined' ? sessionStorage : null,
      PLATFORM_STATS_KEY,
      PLATFORM_STATS_TTL_MS,
    );
    if (cached) return cached;
  }
  try {
    const res = await request('/api/stats');
    if (!Number.isInteger(res.activeCount)) return null;
    const data = {
      activeCount: res.activeCount,
    };
    writeStorageCache(
      typeof sessionStorage !== 'undefined' ? sessionStorage : null,
      PLATFORM_STATS_KEY,
      data,
    );
    return data;
  } catch (err) {
    console.warn('[directoryApi] Failed to fetch platform stats', err);
    const fallback = readStorageCache(
      typeof sessionStorage !== 'undefined' ? sessionStorage : null,
      PLATFORM_STATS_KEY,
      PLATFORM_STATS_TTL_MS,
    );
    return fallback;
  }
}

const ROOM_RECORD_TTL_MS = 60 * 1000; // 60s in sessionStorage

/** Read one auction directory row with 1-minute session cache */
export async function fetchAuctionRecord(roomId) {
  if (!roomId) return null;
  const key = `crickauction_cache_room_${roomId}`;
  const cached = readStorageCache(
    typeof sessionStorage !== 'undefined' ? sessionStorage : null,
    key,
    ROOM_RECORD_TTL_MS,
  );
  if (cached) return cached;

  try {
    const res = await request(`/api/auctions/${encodeURIComponent(roomId)}`);
    const record = res.data || null;
    if (record) {
      writeStorageCache(
        typeof sessionStorage !== 'undefined' ? sessionStorage : null,
        key,
        record,
      );
    }
    return record;
  } catch (err) {
    console.warn('[directoryApi] Failed to fetch auction record', err);
    return (
      readStorageCache(
        typeof sessionStorage !== 'undefined' ? sessionStorage : null,
        key,
        Infinity,
      ) || null
    );
  }
}

async function signedInHeaders() {
  await auth.authStateReady();
  if (!auth.currentUser) throw new Error('Please sign in again.');
  return { Authorization: `Bearer ${await auth.currentUser.getIdToken()}` };
}

const TEAMS_TTL_MS = 10 * 60 * 1000; // 10 minutes session cache (squads are immutable)

/** Fetch teams for an auction with 10-minute session cache */
export async function fetchTeamsForAuction(auctionId) {
  if (!auctionId) return [];
  const key = `crickauction_cache_teams_${auctionId}`;
  const cached = readStorageCache(
    typeof sessionStorage !== 'undefined' ? sessionStorage : null,
    key,
    TEAMS_TTL_MS,
  );
  if (cached) return cached;

  try {
    const res = await request(`/api/teams?auctionId=${encodeURIComponent(auctionId)}`);
    const teams = res.data || [];
    if (teams.length > 0) {
      writeStorageCache(
        typeof sessionStorage !== 'undefined' ? sessionStorage : null,
        key,
        teams,
      );
    }
    return teams;
  } catch (err) {
    console.warn('[directoryApi] Failed to fetch teams for auction', err);
    return (
      readStorageCache(
        typeof sessionStorage !== 'undefined' ? sessionStorage : null,
        key,
        Infinity,
      ) || []
    );
  }
}

const HISTORY_TTL_MS = 5 * 60 * 1000; // 5 minutes in localStorage

/** Fetch a user's recent auctions history with 3-minute persistent cache */
export async function fetchUserHistory(userId) {
  if (!userId) return [];
  const key = `crickauction_cache_history_${userId}`;
  const cached = readStorageCache(
    typeof localStorage !== 'undefined' ? localStorage : null,
    key,
    HISTORY_TTL_MS,
  );
  if (cached) return cached;

  try {
    const res = await request(`/api/history?userId=${encodeURIComponent(userId)}`);
    const list = res.data || [];
    writeStorageCache(
      typeof localStorage !== 'undefined' ? localStorage : null,
      key,
      list,
    );
    return list;
  } catch (err) {
    console.warn('[directoryApi] Failed to fetch user history', err);
    return (
      readStorageCache(
        typeof localStorage !== 'undefined' ? localStorage : null,
        key,
        Infinity,
      ) || []
    );
  }
}

/** Delete an individual team / history entry */
/** Admin: fetch all auctions and aggregated stats */
export async function fetchAdminAuctions(archivedOnly = false) {
  try {
    const path = archivedOnly ? '/api/admin/auctions?status=archived' : '/api/admin/auctions';
    const res = await request(path, { headers: await signedInHeaders() });
    return {
      totalCount: res.totalCount || 0,
      activeCount: res.activeCount || 0,
      completedCount: res.completedCount || 0,
      auctions: res.auctions || [],
      error: null,
    };
  } catch (err) {
    console.warn('[directoryApi] Failed to fetch admin auctions', err);
    return {
      totalCount: 0,
      activeCount: 0,
      completedCount: 0,
      auctions: [],
      error: err,
    };
  }
}

/** Fetch cached AI squad analysis for an auction */
export async function getAuctionAiRating(auctionId) {
  if (!auctionId) return { success: false, analysis: null };
  try {
    return await request(`/api/auctions/${auctionId}/ai-rating`);
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/** Generate and cache AI squad analysis for an auction */
export async function generateAuctionAiRating(auctionId, payload) {
  if (!auctionId || !payload) return { success: false, analysis: null };
  try {
    return await request(`/api/auctions/${auctionId}/ai-rating`, {
      method: 'POST',
      body: JSON.stringify(payload),
      headers: {
        'X-CrickAuction-Client': 'crickauction-web',
        ...await signedInHeaders(),
      },
    });
  } catch (err) {
    return { success: false, error: err.message, status: err.status };
  }
}
