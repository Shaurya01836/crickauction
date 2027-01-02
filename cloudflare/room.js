import { generatePlayerOrder, getPlayerByOrderIndex, getNextUnsoldPlayerIndex, getSquadConstraintError, getSquadEntryId, MAX_CHAT_LENGTH, MAX_GIF_URL_LENGTH, trimMessages, validateUsername, dedupeDisplayName } from '../src/lib/auctionRules.js';
import { recoverLotTimer, transactBid, transactTeamSale } from '../src/lib/auctionTransactions.js';
import { calculateBotDelay } from '../src/lib/soloAuctionSession.js';
import { evaluateBotBid } from '../src/lib/botEngine.js';
import { simulateBotLot } from '../src/lib/botSimulation.js';
import { calculateCustomTeamState } from '../src/data/retentions.js';
import { buildMega2025InitialTeams } from '../src/data/mega2025Players.js';
import { getTeamsForMode, pickRandomBotName } from '../src/data/teams.js';
import { MATCHMAKING_COUNTDOWN_MS, getNextMatchmakingHost } from '../src/lib/matchmaking.js';
import { formatPurse } from '../src/lib/auctionDisplay.js';

const defaultBidTimer = 10;
export const HOST_TRANSFER_GRACE_MS = 10_000;
const modes = new Map(Object.entries({
  mega: [120, 25, 8], mega2025: [120, 25, 8], mini: [130, 25, 8], hundred: [2.05, 16, 4],
  sprint5: [60, 5, 2], sprint11: [90, 11, 4], legends: [100, 11, 4],
  vintage: [120, 25, 8],
}));
function requireRule(ok, message) {
  if (!ok) throw new Error(message);
}
const humans = r => r.players.filter(p => !p.isBot);
// Existing lobbies keep the bot policy they started with.
const canAutoFill = r => r.settings?.autoFillBots !== false && r.isPublic && humans(r).filter(p => p.isOnline).length >= 3;
const teams = r => getTeamsForMode(r.auctionType);
const free = r => teams(r).filter(t => !r.players.some(p => p.team === t.id));
const lotPlayer = r => getPlayerByOrderIndex(r.playerOrder[r.currentIndex], r.auctionType, r.settings);

function log(r, now, text, extra = {}) {
  r.messages.push({ id: crypto.randomUUID(), timestamp: now, userId: 'system', userName: 'System', type: 'log', text, ...extra });
  r.messages = trimMessages(r.messages);
}
function releaseTeam(r, id) {
  if (r.status === 'waiting' && r.auctionType === 'mini' && !r.settings?.miniRetentions) {
    const csk = r.roomTeams.find(t => t.userId === id && t.teamId === 'CSK');
    if (csk) {
      const { teamId, squad, spent, budgetRemaining } = csk;
      (r.vacantTeams ??= {}).CSK = { teamId, squad, spent, budgetRemaining };
    }
  }
  r.roomTeams = r.roomTeams.filter(t => t.userId !== id);
}
function removePlayer(r, id) {
  r.players = r.players.filter(p => p.id !== id);
  releaseTeam(r, id);
}
function seat(r, id, name, team, isBot = false, retained) {
  let player = r.players.find(p => p.id === id);
  const franchise = teams(r).find(t => t.id === team);
  requireRule(!team || franchise, 'Unknown franchise.');
  const occupant = team && r.players.find(p => p.team === team && p.id !== id);
  if (occupant) {
    requireRule(!isBot && occupant.isBot, 'This team is already taken.');
    removePlayer(r, occupant.id);
  }
  if (!player) {
    const check = name == null ? { ok: true, value: 'Manager' } : validateUsername(name);
    requireRule(check.ok, check.error);
    const displayName = isBot ? check.value : dedupeDisplayName(check.value, r.players.filter(p => p.id !== id).map(p => p.name));
    player = { id, name: displayName, isHost: id === r.hostId, isBot, isOnline: isBot };
    r.players.push(player);
  }
  if (player.team === team) return;
  Object.assign(player, { team, teamName: franchise?.name || 'Unknown' });
  releaseTeam(r, id);
  if (team) {
    const saved = r.auctionType === 'mini' && team === 'CSK' && r.vacantTeams?.CSK;
    if (saved) delete r.vacantTeams.CSK;
    const mini = r.auctionType === 'mini' && calculateCustomTeamState(team, retained, r.settings);
    const mega2025 = r.auctionType === 'mega2025' ? buildMega2025InitialTeams([franchise])[0] : null;
    r.roomTeams.push({ id: r.id + '_' + id, auctionId: r.id, userId: id, teamId: team, teamName: franchise.name,
      budgetRemaining: saved?.budgetRemaining ?? mini?.remainingPurse ?? mega2025?.budget ?? r.settings.budget,
      spent: saved?.spent ?? mini?.totalSpent ?? (mega2025 ? r.settings.budget - mega2025.budget : 0),
      squad: saved?.squad ?? mini?.retainedSquad ?? mega2025?.squad ?? [] });
  }
}
export function createRoom(id, uid, a, now) {
  requireRule(modes.has(a.auctionType), 'Unknown auction mode.');
  const hostCheck = a.name == null ? { ok: true, value: 'Manager' } : validateUsername(a.name);
  requireRule(hostCheck.ok, hostCheck.error);
  const [budget, squadLimit, overseasLimit] = modes.get(a.auctionType);
  const r = { id, hostId: uid, hostName: hostCheck.value, server: 'server-1', status: 'waiting',
    isPublic: a.isPublic === true, isMatchmaking: a.isMatchmaking === true, auctionType: a.auctionType,
    squadLimit, overseasLimit, settings: { budget, bidTimer: defaultBidTimer, autoFillBots: false,
      ...(a.auctionType === 'mini' && { miniRoster: '2027-12-03', miniRetentions: 2 }),
      ...(a.auctionType === 'legends' && { legendsRoster: 'v2' }) }, createdAt: now,
    playerOrder: generatePlayerOrder(a.auctionType), currentIndex: 0, currentAuction: { status: 'waiting' },
    players: [], bannedPlayers: [], roomTeams: [], messages: [], cooldown: {}, botAt: null };
  if (r.isMatchmaking) r.matchmakingEndsAt = now + MATCHMAKING_COUNTDOWN_MS;
  seat(r, uid, a.name, a.team || '', false, a.customRetainedIds);
  return r;
}
function verifiedSettlement(room, live) {
  if (!live.playerId || lotPlayer(room)?.id !== live.playerId || !room.roomTeams?.length) return false;
  let owner;
  for (const team of room.roomTeams) {
    if (!Array.isArray(team.squad)) return false;
    for (const player of team.squad) {
      if (getSquadEntryId(player) !== live.playerId) continue;
      if (owner || (player.bid != null && Number(player.bid) !== Number(live.currentBid))) return false;
      owner = team;
    }
  }
  if (live.status === 'unsold') return !owner && !live.highBidderId && !live.highBidderTeamId && Number(live.currentBid ?? 0) === 0;
  return !!live.highBidderId && owner?.userId === live.highBidderId && Number.isFinite(Number(live.currentBid)) && Number(live.currentBid) > 0 &&
    (!live.highBidderTeamId || live.highBidderTeamId === owner.teamId);
}

export function restoreRoomState(room, { importing = false } = {}) {
  const mode = modes.get(room.auctionType);
  if (importing && !mode) throw new Error('Unknown auction type in ' + room.id);
  if (!mode) return room;
  // Only fill gameplay defaults. Missing roster versions identify older auctions.
  if (!room.settings || typeof room.settings !== 'object' || Array.isArray(room.settings)) room.settings = {};
  const settings = room.settings;
  for (const key of ['budget', 'bidTimer']) {
    const value = typeof settings[key] === 'string' ? Number(settings[key]) : settings[key];
    if (Number.isFinite(value) && value > 0) settings[key] = value;
    else settings[key] = key === 'budget' ? mode[0] : defaultBidTimer;
  }
  if (room.status === 'active') {
    const currentAuction = recoverLotTimer(room.currentAuction, settings.bidTimer);
    if (['sold','unsold'].includes(currentAuction?.status) &&
        (importing || !(Number.isFinite(currentAuction.timerEndsAt) && currentAuction.timerEndsAt > 0))) {
      // A verified result is due for progression only. Never run settlement a second time.
      const saved = Number(currentAuction.timerEndsAt);
      const verified = verifiedSettlement(room, currentAuction);
      if (importing && !verified) throw new Error('Cannot verify the saved lot result in ' + room.id);
      const timerEndsAt = verified ? (Number.isFinite(saved) && saved > 0 ? saved : 1) : null;
      if (currentAuction.timerEndsAt !== timerEndsAt || room.botAt != null) {
        return { ...room, currentAuction: { ...currentAuction, timerEndsAt }, botAt: null };
      }
    }
    if (currentAuction?.status === 'paused' && room.botAt != null) return { ...room, currentAuction, botAt: null };
    if (currentAuction !== room.currentAuction) return { ...room, currentAuction };
  }
  return room;
}
export function scheduleBot(r, now) {
  const live = r.currentAuction;
  r.botAt = null;
  if (r.status === 'waiting' && canAutoFill(r) && free(r).length) {
    r.botAt = now + 20000 + Math.floor(Math.random() * 10001);
  } else if (r.status === 'active' && live.status === 'bidding' && r.players.some(p => p.isBot)) {
    r.botAt = now + Math.floor(calculateBotDelay({ currentBid: live.currentBid, timerMs: r.settings.bidTimer * 1000, remainingMs: live.timerEndsAt - now }));
  }
}
function openLot(r, now, delay) {
  r.currentAuction = { playerId: lotPlayer(r).id, status: 'bidding', currentBid: 0, highBidderId: '', highBidderName: 'No Bids', timerEndsAt: now + delay };
  scheduleBot(r, now);
}
function bid(r, uid, a, now) {
  const team = r.roomTeams.find(t => t.userId === uid);
  requireRule(r.status === 'active' && r.currentAuction.status === 'bidding', 'Bidding is closed.');
  const player = lotPlayer(r);
  const error = getSquadConstraintError({ team, player, ...r });
  requireRule(!error, error);
  requireRule(a.expectedPlayerId === r.currentAuction.playerId && (a.amount == null || Number.isFinite(a.amount)), 'Bid is no longer valid.');
  const live = transactBid(r.currentAuction, { userId: uid, userName: r.players.find(p => p.id === uid).name,
    teamId: team.teamId, playerId: a.expectedPlayerId, now, timerMs: r.settings.bidTimer * 1000,
    budget: team.budgetRemaining, basePrice: player.basePrice, playerSet: player.set, auctionType: r.auctionType, targetBid: a.amount });
  requireRule(live, 'Bid is no longer valid.');
  r.currentAuction = live;
  scheduleBot(r, now);
  return 'BID_PLACED';
}
function finalize(r, now) {
  const live = r.currentAuction;
  const player = lotPlayer(r);
  const sold = !!live.highBidderId;
  live.status = sold ? 'sold' : 'unsold';
  live.timerEndsAt = now + (sold ? 5000 : 2000);
  r.botAt = null;
  if (sold) {
    const index = r.roomTeams.findIndex(t => t.userId === live.highBidderId);
    const team = transactTeamSale(r.roomTeams[index], { roomId: r.id, playerId: player.id, bid: live.currentBid,
      winnerId: live.highBidderId, winnerTeamId: live.highBidderTeamId, initialBudget: r.settings.budget, auctionType: r.auctionType });
    r.roomTeams[index] = team;
    Object.assign(r.players.find(p => p.id === live.highBidderId), { spent: team.spent, squadCount: team.squad.length });
    log(r, now, player.name + ' SOLD to ' + live.highBidderName + ' for ' + formatPurse(live.currentBid, r.auctionType),
      { type: 'sold_card', metadata: { playerId: player.id, teamId: team.teamId, bid: live.currentBid, buyerId: live.highBidderId, buyerName: live.highBidderName } });
  } else log(r, now, player.name + ' UNSOLD');
  return sold ? 'LOT_SOLD' : 'LOT_UNSOLD';
}
function advance(r, now) {
  const curPos = Number.isInteger(r.currentIndex) ? r.currentIndex : -1;
  const index = getNextUnsoldPlayerIndex(r.playerOrder, r.currentAuction.playerId, r.roomTeams, r.auctionType, curPos, r.settings);
  if (index == null) return finish(r);
  const nextPos = r.playerOrder.indexOf(index, Math.max(0, curPos + 1));
  r.currentIndex = nextPos !== -1 ? nextPos : r.playerOrder.indexOf(index);
  if (humans(r).every(p => !p.isOnline)) {
    r.currentAuction = { playerId: lotPlayer(r).id, status: 'paused', currentBid: 0, highBidderId: '', highBidderName: 'No Bids', remainingMs: r.settings.bidTimer * 1000, pausedAt: now };
    r.botAt = null;
    return 'AUCTION_STATUS';
  }
  openLot(r, now, r.settings.bidTimer * 1000);
  return 'NEXT_LOT';
}
function finish(r) {
  r.status = 'completed';
  r.currentAuction.status = 'completed';
  r.botAt = null;
  return 'AUCTION_STATUS';
}
function addBot(r, team) {
  seat(r, 'bot_' + team, pickRandomBotName(r.players.map(p => p.name), Math.random, r.auctionType), team, true);
}
export function alarmRoom(r, now) {
  const live = r.currentAuction;
  if (r.status === 'waiting' && r.hostTransferAt != null && now >= r.hostTransferAt) {
    r.hostTransferAt = null;
    if (!r.players.find(p => p.id === r.hostId)?.isOnline) {
      const next = getNextMatchmakingHost(r.players, r.hostId);
      if (next) {
        r.hostId = next.id;
        r.hostName = next.name;
        for (const member of r.players) member.isHost = member.id === next.id;
        return 'PRESENCE_UPDATE';
      }
    }
    return;
  }
  if (r.status !== 'waiting' && r.hostTransferAt != null) r.hostTransferAt = null;
  if (r.status === 'active' && live.status !== 'paused' && live.timerEndsAt != null && now >= live.timerEndsAt) {
    return live.status === 'bidding' ? finalize(r, now) : advance(r, now);
  }
  if (!r.botAt || now < r.botAt) return;
  r.botAt = null;
  if (r.status === 'waiting') {
    if (!canAutoFill(r)) return;
    const choices = free(r).filter(t => !(r.cooldown[t.id] > now));
    if (choices.length) addBot(r, choices[Math.floor(Math.random() * choices.length)].id);
    scheduleBot(r, now);
    return 'BOT_ADDED';
  }
  for (const t of r.roomTeams.filter(t => t.userId.startsWith('bot_')).sort(() => Math.random() - 0.5)) {
    const proposal = evaluateBotBid({ ...r, ...live, initialBudget: r.settings.budget, player: lotPlayer(r), botTeam: t });
    if (proposal) return bid(r, t.userId, { amount: proposal.nextBid, expectedPlayerId: live.playerId }, now);
  }
}
export function nextDeadline(r) {
  const hostGrace = r.status === 'waiting' && r.hostTransferAt != null ? r.hostTransferAt : Infinity;
  return Math.min(r.botAt || Infinity, hostGrace, r.status === 'active' && r.currentAuction.status !== 'paused' ? r.currentAuction.timerEndsAt ?? Infinity : Infinity);
}
export function presence(r, uid, online, now) {
  const p = r.players.find(p => p.id === uid);
  if (!p || p.isOnline === online) return;
  p.isOnline = online;
  if (r.status === 'waiting') {
    const host = r.players.find(m => m.id === r.hostId);
    if (host?.isOnline) {
      r.hostTransferAt = null;
    } else if (getNextMatchmakingHost(r.players, r.hostId) && r.hostTransferAt == null) {
      r.hostTransferAt = now + HOST_TRANSFER_GRACE_MS;
    }
  }
  const live = r.currentAuction;
  if (r.status === 'active' && (uid === r.hostId || humans(r).every(m => !m.isOnline))) {
    if (!online && live.status === 'bidding' && live.timerEndsAt > now) {
      Object.assign(live, { status: 'paused', remainingMs: live.timerEndsAt - now, pausedAt: now });
      r.botAt = null;
    } else if (online && uid === r.hostId && live.status === 'paused' && live.pausedAt) {
      Object.assign(live, { status: 'bidding', timerEndsAt: now + Math.max(2000, live.remainingMs), remainingMs: null, pausedAt: null });
      scheduleBot(r, now);
    }
  }
  if (r.status === 'waiting') scheduleBot(r, now);
  return 'PRESENCE_UPDATE';
}
export function command(r, uid, a, now) {
  requireRule(!r.bannedPlayers.includes(uid), 'You have been kicked from this room and cannot rejoin.');
  const member = r.players.find(p => p.id === uid);
  const live = r.currentAuction;
  if (a.type === 'join' || a.type === 'team') {
    requireRule(!['completed','cancelled'].includes(r.status), 'This auction has already ended.');
    if (member && a.type === 'join' && (!a.team || member.team === a.team)) return;
    const watchingActiveRoom = r.status === 'active' && a.type === 'join' && !a.team;
    requireRule((r.status === 'waiting' || watchingActiveRoom) && (a.type === 'join' || member), 'This lobby is closed.');
    const capacity = teams(r).length;
    const occupied = a.team
      ? humans(r).filter(p => p.team).length
      : r.players.filter(p => !p.isBot && (p.team || p.isOnline)).length;
    requireRule(member || occupied < capacity, 'This lobby is full.');
    seat(r, uid, a.name, a.team || '');
    return 'PLAYER_UPDATED';
  }
  requireRule(member, 'Join the room first.');
  if (a.type === 'leave') {
    requireRule(r.status === 'waiting' && r.hostId !== uid, 'Host must cancel the room.');
    removePlayer(r, uid);
    scheduleBot(r, now);
    return 'PLAYER_REMOVED';
  }
  if (a.type === 'chat') {
    const maxLen = a.kind === 'gif' ? MAX_GIF_URL_LENGTH : MAX_CHAT_LENGTH;
    requireRule(typeof a.text === 'string' && a.text.trim() && ['text','gif'].includes(a.kind) && a.text.length <= maxLen,
      a.kind === 'gif' ? 'Invalid GIF message.' : `Message must be ${MAX_CHAT_LENGTH} characters or less.`);
    log(r, now, a.text, { userId: uid, userName: member.name, type: a.kind });
    return 'CHAT_MESSAGE';
  }
  if (a.type === 'bid') return bid(r, uid, a, now);
  if (a.type === 'pass') {
    requireRule(r.status === 'active' && member.team && live.playerId === a.expectedPlayerId && live.status === a.expectedStatus, 'Lot has changed.');
    if (['sold','unsold'].includes(live.status)) {
      requireRule(uid === r.hostId, 'Only the host can skip the reveal.');
      requireRule(live.timerEndsAt != null, 'Saved result is inconsistent. Cannot advance this lot.');
      return advance(r, now);
    }
    requireRule(live.status === 'bidding' && live.timerEndsAt > now, 'Bidding is closed.');
    live.passes ||= {};
    if (live.passes[uid]) delete live.passes[uid];
    else live.passes[uid] = true;
    if (humans(r).filter(p => p.team).every(p => live.passes[p.id])) {
      const bots = r.roomTeams.filter(t => t.userId.startsWith('bot_'));
      const result = simulateBotLot({ ...r, ...live, botTeams: bots, player: lotPlayer(r), initialBudget: r.settings.budget });
      if (result.isSold) Object.assign(live, { currentBid: result.finalBid, highBidderId: result.winnerId, highBidderName: result.winnerName, highBidderTeamId: result.winnerTeamId });
      return finalize(r, now);
    }
    return 'PASS_UPDATE';
  }
  requireRule(uid === r.hostId, 'Only the host can do that.');
  if ((a.type === 'start' && r.status === 'active') || (a.type === 'end' && r.status === 'completed')) return;
  if (a.type === 'kick' && r.status === 'active') {
    const target = r.players.find(p => p.id === a.target);
    requireRule(target && target.id !== uid, 'Invalid manager.');
    r.bannedPlayers.push(target.id);
    removePlayer(r, target.id);
    if (['bidding','paused'].includes(live.status) && live.highBidderId === target.id) Object.assign(live, { currentBid: 0, highBidderId: '', highBidderName: 'No Bids', highBidderTeamId:'', passes:null });
    log(r, now, target.name + ' has been removed from the session.');
    return 'PLAYER_REMOVED';
  }
  if (['start','kick','addBot','removeBot','fill','reset','cancel','convert'].includes(a.type)) {
    requireRule(r.status === 'waiting', 'This lobby is closed.');
    if (a.type === 'start') {
      requireRule(r.players.filter(p => p.team).length >= 2, 'Add at least 2 teams to start the auction.');
      r.status = 'active';
      r.hostTransferAt = null;
      openLot(r, now, 15000);
      log(r, now, 'Auction started!');
    } else if (a.type === 'cancel' || a.type === 'convert') {
      requireRule(a.type !== 'convert' || humans(r).length === 1, 'Another manager joined the lobby.');
      r.status = 'cancelled';
      r.botAt = null;
    } else if (a.type === 'reset') r.matchmakingEndsAt = now + MATCHMAKING_COUNTDOWN_MS;
    else if (a.type === 'kick' || a.type === 'removeBot') {
      const target = r.players.find(p => p.id === a.target);
      requireRule(target && target.id !== uid && (a.type === 'kick' || target.isBot), 'Invalid manager.');
      if (target.isBot) r.cooldown[target.team] = now + 30000;
      else r.bannedPlayers.push(target.id);
      removePlayer(r, target.id);
      scheduleBot(r, now);
      return target.isBot ? 'BOT_REMOVED' : 'PLAYER_REMOVED';
    } else {
      requireRule(!r.isPublic && !r.isMatchmaking, 'Bots can only be added in private rooms.');
      const slots = free(r).filter(t => a.type === 'fill' || t.id === a.team);
      for (const t of slots) addBot(r, t.id);
      scheduleBot(r, now);
      return 'BOT_ADDED';
    }
    return 'AUCTION_STATUS';
  }
  requireRule(r.status === 'active', 'Auction is not active.');
  if (a.type === 'end') return finish(r);
  if (a.type === 'settings') {
    requireRule([5,10,15,20].includes(a.bidTimer), 'Invalid timer.');
    r.settings.bidTimer = a.bidTimer;
  } else if (a.type === 'pause') {
    if (live.status !== 'bidding' || live.timerEndsAt - now < 2000) return;
    Object.assign(live, { status: 'paused', remainingMs: live.timerEndsAt - now });
    r.botAt = null;
    log(r, now, 'Auction PAUSED by Admin');
  } else if (a.type === 'resume') {
    if (live.status !== 'paused') return;
    Object.assign(live, { status: 'bidding', timerEndsAt: now + Math.max(2000, live.remainingMs), remainingMs: null, pausedAt: null });
    scheduleBot(r, now);
    log(r, now, 'Auction RESUMED by Admin');
  } else throw new Error('Unknown room command.');
  return 'AUCTION_STATUS';
}
