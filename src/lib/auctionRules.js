import { IPL_PLAYERS } from '../data/players.js';
import { HUNDRED_PLAYERS } from '../data/hundredPlayers.js';
import { appendedMiniProfiles, getMiniAuctionPoolIndices, miniPlayerPool, officialMiniProfiles } from '../data/miniAuctionPlayers.js';
import { vintagePlayerPool } from '../data/vintagePlayers.js';
import { buildMega2025InitialTeams, MEGA2025_TEAM_CONFIG, mega2025PlayerPool } from '../data/mega2025Players.js';
import { legendPlayerPool } from '../data/legendPlayers.js';
import { countOverseas, isOverseasPlayer, r2, r4, toFiniteNumber } from './auctionDisplay.js';

const mega2025ExclusiveRetentions = buildMega2025InitialTeams(Object.keys(MEGA2025_TEAM_CONFIG).map(id => ({ id })))
  .flatMap(team => team.squad.filter(player => player.id.startsWith('m2025_ret_')));
const legendExclusivePlayers = legendPlayerPool.filter(p => p.id.startsWith('leg_'));
export const ALL_PLAYERS = [...IPL_PLAYERS, ...HUNDRED_PLAYERS, ...officialMiniProfiles.filter(p => p.id.startsWith('mini2027_')), ...vintagePlayerPool, ...mega2025PlayerPool, ...mega2025ExclusiveRetentions, ...legendExclusivePlayers];
const officialMiniById = new Map([...officialMiniProfiles, ...appendedMiniProfiles].map(p => [p.id, p]));
const legendById = new Map(legendPlayerPool.map(p => [p.id, p]));
export function auctionPlayerById(id, auction) {
  if (auction?.settings?.miniRoster === '2027-12-03' && officialMiniById.has(id)) return officialMiniById.get(id);
  if (auction?.auctionType === 'legends' && legendById.has(id)) return legendById.get(id);
  return findPlayerById(id);
}

export const getPlayerPoolForMode = (auctionType, settings) =>
  auctionType === 'hundred' ? HUNDRED_PLAYERS
    : auctionType === 'mini' ? miniPlayerPool
    : auctionType === 'vintage' ? vintagePlayerPool
    : auctionType === 'mega2025' ? mega2025PlayerPool
    : auctionType === 'legends' ? (settings && !settings.legendsRoster ? IPL_PLAYERS : legendPlayerPool)
    : IPL_PLAYERS;

export const getPlayerByOrderIndex = (idx, auctionType, settings) =>
  getPlayerPoolForMode(auctionType, settings)[idx];

export const findPlayerById = (id) =>
  ALL_PLAYERS.find((p) => p.id === id);

/**
 * Pure auction rules used by the cloud (RTDB) engine. Keeping these in one
 * place lets the regression tests exercise the real logic.
 */

export const shuffleArray = (array) => {
  const a = [...array];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const modernBands = [[75, 80], [70, 74], [65, 69], [60, 64], [56, 59]];
const modernRoles = ['Batters & wicket-keepers', 'Bowlers', 'All-rounders'];
export const modernSetNames = ['Marquee', ...[...modernBands, [0, 55]].flatMap((_, idx) =>
  modernRoles.map(role => `Set ${idx + 1} · ${role}`))];

export function modernSetIndex(player) {
  if (player.rating >= 81) return 0;
  const band = modernBands.findIndex(([min]) => player.rating >= min);
  const bandIdx = band < 0 ? modernBands.length : band;
  const role = player.role === 'Bowler' ? 1 : player.role === 'All-Rounder' ? 2 : 0;
  return 1 + bandIdx * modernRoles.length + role;
}

const ratingBand = (rating) => Math.floor(Math.min(Number(rating) || 0, 70) / 5);

export function bandSetLabel(player) {
  const num = Math.min(4, Math.max(1, 15 - ratingBand(player?.rating)));
  return `Set ${num}`;
}

export function generatePlayerOrder(auctionType = 'mega', options = {}) {
  if (auctionType === 'hundred') {
    const marquee = [];
    const rest = [];
    HUNDRED_PLAYERS.forEach((p, i) => {
      if (p.basePrice >= 0.075) marquee.push(i);
      else rest.push(i);
    });
    return [...shuffleArray(marquee), ...shuffleArray(rest)];
  }

  if (auctionType === 'mini') {
    const indices = getMiniAuctionPoolIndices(options.userReleasedPlayerIds);
    return shuffleArray(indices).sort((a, b) => (miniPlayerPool[a].miniSetNumber ?? Infinity) - (miniPlayerPool[b].miniSetNumber ?? Infinity));
  }
  if (auctionType === 'vintage') {
    const indices = vintagePlayerPool.map((_, i) => i);
    return shuffleArray(indices).sort((a, b) => (vintagePlayerPool[a].vintageSetNumber ?? Infinity) - (vintagePlayerPool[b].vintageSetNumber ?? Infinity));
  }
  if (auctionType === 'mega2025') {
    const indices = mega2025PlayerPool.map((_, i) => i);
    return shuffleArray(indices).sort((a, b) => (mega2025PlayerPool[a].mega2025SetNumber ?? Infinity) - (mega2025PlayerPool[b].mega2025SetNumber ?? Infinity));
  }
  if (auctionType === 'legends') {
    const indices = legendPlayerPool.map((_, i) => i);
    return shuffleArray(indices).sort((a, b) => (legendPlayerPool[a].legendSetNumber ?? Infinity) - (legendPlayerPool[b].legendSetNumber ?? Infinity));
  }

  const sets = modernSetNames.map(() => []);
  IPL_PLAYERS.forEach((player, index) => {
    if (player.set !== 'Legends') sets[modernSetIndex(player)].push(index);
  });
  return sets.flatMap(shuffleArray);
}

/**
 * Safely resolves the next unowned, unsold player index from playerOrder.
 * Guarantees that no player already present in any team squad can EVER be chosen again.
 *
 * @param {Array|Object} playerOrder - Shuffled array of player indices or RTDB object
 * @param {string} currentPlayerId - The player ID of the currently finished lot
 * @param {Iterable<string>|Array<object>|Set<string>} teamsOrSoldIds - Teams array or Set of sold player IDs
 * @returns {number|undefined} The index in IPL_PLAYERS of the next unsold player, or undefined if auction is complete
 */
export function getNextUnsoldPlayerIndex(playerOrder, currentPlayerId, teamsOrSoldIds, auctionType = 'mega', currentPos = null, settings = null) {
  const pool = getPlayerPoolForMode(auctionType, settings);
  const order = Array.isArray(playerOrder)
    ? playerOrder
    : playerOrder && typeof playerOrder === 'object'
      ? Object.values(playerOrder)
      : [];

  if (order.length === 0) return undefined;

  // Build the set of already owned/sold player IDs
  const soldIds = teamsOrSoldIds instanceof Set
    ? teamsOrSoldIds
    : new Set();

  if (!(teamsOrSoldIds instanceof Set)) {
    const list = Array.isArray(teamsOrSoldIds)
      ? teamsOrSoldIds
      : teamsOrSoldIds && typeof teamsOrSoldIds === 'object'
        ? Object.values(teamsOrSoldIds)
        : [];
    list.forEach((t) => {
      (t.squad || []).forEach((p) => {
        const pid = typeof p === 'string' ? p : p?.id;
        if (pid) soldIds.add(pid);
      });
    });
  }

  // Prefer explicit currentPos to guarantee forward progression even if a legacy pool had duplicate IDs
  const curPos = Number.isInteger(currentPos) && currentPos >= 0 && currentPos < order.length
    ? currentPos
    : order.findIndex((idx) => pool[idx] && pool[idx].id === currentPlayerId);
  const startPos = curPos !== -1 ? curPos + 1 : 0;

  // Search forward from current position for the first player not yet sold
  for (let i = startPos; i < order.length; i++) {
    const candidateIdx = order[i];
    const candidate = pool[candidateIdx];
    if (candidate && !soldIds.has(candidate.id)) {
      return candidateIdx;
    }
  }

  return undefined;
}

export const normalizeSquad = (squad) => mapRoomPlayers(squad, (entry) => entry);

export const getSquadEntryId = (entry) =>
  typeof entry === 'string' ? entry : entry?.id;

/** RTDB may return a dense JSON array or an object keyed by index. */
export function mapRoomPlayers(players, mapper) {
  const list = Array.isArray(players)
    ? players
    : players && typeof players === 'object'
      ? Object.values(players)
      : [];
  return list.filter(Boolean).map(mapper);
}

export const MIN_TEAMS_TO_START = 2;

/** Distinct franchises in the room. Human and bot managers both carry `team`. */
export function countAuctionTeams(players) {
  return new Set(mapRoomPlayers(players, (player) => player.team).filter(Boolean)).size;
}

/** Base price for the opening bid, otherwise the next increment (rounded). */
export function getNextBidAmount(player, currentBid) {
  const current = toFiniteNumber(currentBid, 0);
  if (current === 0) return toFiniteNumber(player?.basePrice, 0);
  if (player?.set === 'Hundred') {
    const step = current < 0.0325 ? 0.0015
      : current < 0.05 ? 0.0025
      : current < 0.10 ? 0.005
      : 0.01;
    return r4(current + step);
  }
  return r2(current + (current < 5 ? 0.2 : 0.25));
}

/**
 * Squad/overseas rules that every winning bid must satisfy. Returns a reason
 * string, or null when the team may bid.
 */
export function getSquadConstraintError({
  team,
  player,
  squadLimit = 25,
  overseasLimit = 8,
  playerIndex,
}) {
  if (!team) return 'Pick a team before bidding';

  const squad = normalizeSquad(team.squad);
  const playerId = player?.id;

  if (squad.some((entry) => getSquadEntryId(entry) === playerId)) {
    return 'This player is already in your squad';
  }

  if (squad.length >= toFiniteNumber(squadLimit, 25)) {
    return 'Squad is full';
  }

  const modeHint = player?.set === 'Hundred' ? 'hundred' : null;
  if (isOverseasPlayer(player, modeHint)) {
    const overseas = countOverseas(squad, playerIndex || ALL_PLAYERS, modeHint);
    if (overseas >= toFiniteNumber(overseasLimit, 8)) {
      return 'Overseas player limit reached';
    }
  }

  return null;
}

/**
 * Merge a manager into a room roster without dropping stats that were already
 * recorded (spent / squadCount / bot flags). Used inside RTDB transactions so
 * two managers joining at the same moment cannot overwrite each other.
 */
export function mergeRoomPlayer(players, player) {
  const list = mapRoomPlayers(players, (entry) => entry);

  const existing = list.find(
    (entry) => entry.id === player.id || entry.userId === player.id,
  );

  return [
    ...list.filter(
      (entry) => entry.id !== player.id && entry.userId !== player.id,
    ),
    { ...(existing || {}), ...player },
  ];
}

/**
 * Decide what `startAuction` should do from the current room/live snapshot.
 * - completed: auction finished, do nothing
 * - running: a lot is already live, never restart it
 * - resume: room is active but the live lot is missing (a start was interrupted)
 * - start: waiting room, create the order and first lot
 */
export function getStartDisposition(room, live) {
  if (!room) return 'missing';
  if (room.status === 'completed') return 'completed';
  // The last lot was finalized; only the room-status write may be missing.
  if (live?.status === 'completed') return 'completed';
  if (live?.status && live.status !== 'waiting') return 'running';
  if (room.status === 'active') return 'resume';
  return 'start';
}

/** Recovery delay before a finalized lot is advanced again by any client. */
export function finalizedLotRecoveryDelay(status) {
  if (status === 'sold') return 6000;
  if (status === 'unsold') return 3000;
  return null;
}

/**
 * Decision predicate for server-side host-disconnect auto-pause.
 * The server-side onDisconnect fallback must only be armed when:
 * 1. The client socket is actively connected.
 * 2. The client is the host.
 * 3. This tab is the designated primary tab for this host session.
 * 4. The room is actively running (not waiting/completed).
 * 5. The live lot is actively bidding (not paused/sold/unsold/completed).
 * 6. A valid lot/player is active.
 */
export function shouldArmDisconnectPause({
  socketConnected,
  isHost,
  isPrimaryTab = true,
  roomStatus,
  liveStatus,
  playerId,
}) {
  return Boolean(
    socketConnected &&
    isHost &&
    isPrimaryTab &&
    roomStatus === 'active' &&
    liveStatus === 'bidding' &&
    playerId,
  );
}

/**
 * Action resolver for the onDisconnect lifecycle.
 * Prevents stale operations from lingering or overwriting newer lots/completed rooms.
 */
export function resolveDisconnectAction({
  shouldArm,
  currentlyArmed,
  armedLotId,
  currentLotId,
}) {
  if (shouldArm) {
    if (currentlyArmed && armedLotId !== currentLotId) {
      return 'rearm';
    }
    if (!currentlyArmed) {
      return 'arm';
    }
    return 'none';
  }
  if (currentlyArmed) {
    return 'cancel';
  }
  return 'none';
}

export const MAX_CHAT_LENGTH = 500;
export const MAX_GIF_URL_LENGTH = 1000;
const MAX_CHAT_MESSAGES = 50;
const MAX_SYSTEM_LOGS = 50;

/**
 * Keeps user chat and system activity logs bounded independently so chat spam
 * cannot evict SOLD cards or auction logs.
 */
export function trimMessages(messages) {
  if (!Array.isArray(messages) || messages.length <= MAX_CHAT_MESSAGES) return messages || [];
  const system = [];
  const chat = [];
  for (const m of messages) {
    if (m?.type === 'log' || m?.type === 'sold_card') system.push(m);
    else chat.push(m);
  }
  if (system.length <= MAX_SYSTEM_LOGS && chat.length <= MAX_CHAT_MESSAGES) return messages;
  return [...system.slice(-MAX_SYSTEM_LOGS), ...chat.slice(-MAX_CHAT_MESSAGES)]
    .sort((a, b) => (a?.timestamp || 0) - (b?.timestamp || 0));
}

/**
 * Classifies a bid attempt outcome without assuming highBidderId !== userId
 * means rejection (multiplayer ACK resolves bare on accept, or with a
 * superseded snapshot when a higher/equal bid arrived concurrently).
 */
export function classifyBidOutcome({ result, error, playerId, bidToPlace, userId, isSolo = false }) {
  if (error) {
    const msg = error?.message || 'Bid failed';
    if (/disconnected|unconfirmed|timed out|reconnecting/i.test(msg)) {
      return { status: 'network_unknown', isAccepted: false, feedback: msg };
    }
    if (/bidding is closed|lot has changed|no longer valid/i.test(msg)) {
      return { status: 'state_changed', isAccepted: false, feedback: msg };
    }
    return { status: 'rejected', isAccepted: false, feedback: msg };
  }

  const live = result?.currentAuction;
  if (!live) {
    // Bare multiplayer ACK: server explicitly accepted our bid.
    return isSolo
      ? { status: 'rejected', isAccepted: false, feedback: 'Bid was not accepted. Check the current lot and try again.' }
      : { status: 'accepted', isAccepted: true, feedback: null };
  }
  if (live.playerId === playerId && live.highBidderId === userId && live.currentBid === bidToPlace) {
    return { status: 'accepted', isAccepted: true, feedback: null };
  }
  if (isSolo) {
    return { status: 'rejected', isAccepted: false, feedback: 'Bid was not accepted. Check the current lot and try again.' };
  }
  if (live.playerId === playerId && live.highBidderId !== userId && live.currentBid >= bidToPlace) {
    return { status: 'outbid', isAccepted: false, feedback: 'Outbid — place a higher bid.' };
  }
  return { status: 'state_changed', isAccepted: false, feedback: 'Lot changed — check the current player.' };
}

export const MAX_USERNAME_LENGTH = 32;

/**
 * Validates and normalizes a player display name consistently on client and server.
 */
export function validateUsername(raw) {
  const cleaned = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return { ok: false, error: 'Please enter a name.' };
  if (cleaned.length > MAX_USERNAME_LENGTH) {
    return { ok: false, error: `Name must be ${MAX_USERNAME_LENGTH} characters or less.` };
  }
  return { ok: true, value: cleaned };
}

/**
 * Resolves duplicate display names in a room without changing user identity.
 */
export function dedupeDisplayName(name, existingNames) {
  const taken = new Set(existingNames.map(n => String(n || '').toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  for (let n = 2; n < 100; n++) {
    const suffix = ` (${n})`;
    const candidate = name.slice(0, MAX_USERNAME_LENGTH - suffix.length) + suffix;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return name;
}

