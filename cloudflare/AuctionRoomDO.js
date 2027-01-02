import { teamHistoryStatements } from './teamHistory.js';
import { auctionReactions, reactionCooldownMs } from '../src/lib/auctionReactions.js';
import { createRoom, presence, command, alarmRoom, nextDeadline, scheduleBot, restoreRoomState } from './room.js';

function changes(before, after, path, ops) {
  if (before === after) return;
  if (before && after && typeof before === 'object' && typeof after === 'object' &&
      Array.isArray(before) === Array.isArray(after)) {
    if (Array.isArray(after) && after.length < before.length) {
      ops.push([path, after]);
      return;
    }
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (!(key in after)) ops.push([[...path,key]]);
      else changes(before[key], after[key], [...path,key], ops);
    }
  } else ops.push([path, after]);
}
const HOT_KEYS = ['currentAuction', 'botAt', 'hostTransferAt', 'currentIndex', 'dirty', 'dirtyAt'];
const HOT_SET = new Set(HOT_KEYS);
const DELETE_LEGACY_HOT = "DELETE FROM state WHERE key IN ('currentAuction','botAt','currentIndex','dirty')";
const DIRTY_COALESCE_MS = 1500;
const DEFAULT_CLEANUP_RETENTION_MS = 24 * 60 * 60 * 1000;
const CLEANUP_DEFER_MS = 60 * 60 * 1000;

function directoryStatus(r) {
  return r.currentAuction.status === 'paused' ? 'paused' : r.status;
}
function hostOnline(r) { return !!r.players.find(p => p.id === r.hostId)?.isOnline; }

export class AuctionRoomDO {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  }
  readRaw() {
    const raw = Object.fromEntries([...this.sql.exec('SELECT key,value FROM state')].map(row => [row.key, JSON.parse(row.value)]));
    this.hasHotRow = Boolean(raw.hot && typeof raw.hot === 'object');
    this.hasLegacyHot = HOT_KEYS.some(key => key in raw);
    if (!this.hasHotRow) return raw;
    const { hot, ...rest } = raw;
    return { ...rest, ...hot };
  }
  hydratePresence(room) {
    if (!room?.players?.length) return room;
    const onlineUids = new Set();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.readyState === 2 || ws.readyState === 3) continue;
      const uid = ws.deserializeAttachment()?.uid;
      if (uid) onlineUids.add(uid);
    }
    for (const p of room.players) {
      p.isOnline = Boolean(p.isBot || onlineUids.has(p.id));
    }
    return room;
  }
  read({ handlingAlarm = false } = {}) {
    // A new instance reloads from SQLite after hibernation. Callers clone before editing.
    if (this.cachedState) return this.cachedState;
    const room = this.hydratePresence(this.readRaw());
    const restored = restoreRoomState(room);
    // Persist a repaired clock and notify existing sockets through the normal save path.
    if (restored !== room) {
      this.ctx.waitUntil(this.save(room, restored, 'AUCTION_STATUS').catch(error => {
        if (this.cachedState !== restored) throw error;
        return this.schedule(restored);
      }));
    } else if (!handlingAlarm && (room.dirty ||
      (room.status === 'active' && ['sold', 'unsold'].includes(room.currentAuction.status) && room.currentAuction.timerEndsAt != null))) {
      this.ctx.waitUntil(this.ensureRecoveryAlarm(room));
    }
    return this.cachedState = restored;
  }
  async ensureRecoveryAlarm(room) {
    // A restart can interrupt the gap between committing a repair and setting its alarm.
    const alarm = await this.ctx.storage.getAlarm();
    if (this.cachedState === room && (alarm == null || alarm > nextDeadline(room))) await this.schedule(room);
  }
  putHot(room, { cleanLegacy = false } = {}) {
    this.cachedState = undefined;
    const hot = {
      currentAuction: room.currentAuction ?? { status: 'waiting' },
      botAt: room.botAt ?? null,
      hostTransferAt: room.hostTransferAt ?? null,
      currentIndex: room.currentIndex ?? 0,
      dirty: room.dirty ?? null,
      dirtyAt: room.dirtyAt ?? null,
    };
    this.sql.exec('INSERT INTO state (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', 'hot', JSON.stringify(hot));
    if (cleanLegacy) {
      this.sql.exec(DELETE_LEGACY_HOT);
      this.hasLegacyHot = false;
    }
  }
  put(key, value) {
    if (HOT_SET.has(key)) {
      const current = this.cachedState ?? this.readRaw();
      const next = { ...current, [key]: value };
      this.ctx.storage.transactionSync(() => this.putHot(next, { cleanLegacy: Boolean(this.hasLegacyHot) }));
      this.hasHotRow = true;
      return;
    }
    this.cachedState = undefined;
    this.sql.exec('INSERT INTO state (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, JSON.stringify(value));
  }
  snapshot(ws, r) {
    const { dirty, dirtyAt, cooldown, botAt, hostTransferAt, ...room } = r;
    ws.send(JSON.stringify({ type: 'ROOM_SNAPSHOT', room, serverNow: Date.now() }));
  }
  cleanupEnabled() {
    return this.env?.ENABLE_TERMINAL_CLEANUP === 'true';
  }
  cleanupRetentionMs() {
    const val = Number(this.env?.TERMINAL_CLEANUP_RETENTION_MS);
    return Number.isFinite(val) && val > 0 ? val : DEFAULT_CLEANUP_RETENTION_MS;
  }
  hasActiveAiLease(now) {
    try {
      const hasTable = this.sql.exec("SELECT name FROM sqlite_master WHERE type='table' AND name='ai_lease'").length > 0;
      if (!hasTable) return false;
      return this.sql.exec('SELECT slot FROM ai_lease WHERE slot = 1 AND expires > ?', now).length > 0;
    } catch {
      return false;
    }
  }
  async verifyTerminalArchive(r) {
    if (!['completed', 'cancelled'].includes(r.status) || r.dirty) return false;
    const row = await this.env.DB.prepare('SELECT status, settings FROM auctions WHERE id = ? LIMIT 1').bind(r.id).first();
    if (!row || row.status !== r.status) return false;
    if (r.status === 'cancelled') return true;
    try {
      const settings = row.settings ? JSON.parse(row.settings) : null;
      return Array.isArray(settings?.finalTeams) && settings.finalTeams.length > 0;
    } catch {
      return false;
    }
  }
  async schedule(r) {
    const now = Date.now();
    const dirtyAt = r.dirty ? (Number.isFinite(r.dirtyAt) && r.dirtyAt > 0 ? r.dirtyAt : now + DIRTY_COALESCE_MS) : Infinity;
    const baseAt = Math.min(nextDeadline(r), dirtyAt);
    const cleanupAt = this.cleanupEnabled() && ['completed', 'cancelled'].includes(r.status) && !r.dirty && Number.isFinite(r.cleanupAt) && r.cleanupAt > 0
      ? r.cleanupAt
      : Infinity;
    const at = Number.isFinite(baseAt) ? baseAt : cleanupAt;
    const confirmed = this.confirmedAlarm?.at;
    // Always cancel a lingering alarm when nothing is scheduled (paused/completed/idle room).
    if (!Number.isFinite(at)) {
      if (confirmed === null) return;
      this.confirmedAlarm = undefined;
      const alarm = this.confirmedAlarm = {};
      await this.ctx.storage.deleteAlarm();
      alarm.at = null;
      return;
    }
    // Earlier-alarm retention: keep an already-armed wake-up at or before `at`; when it fires,
    // alarm() re-checks authoritative deadlines and reschedules if `at` has not expired yet.
    if (confirmed != null && confirmed > now && confirmed <= at) return;
    this.confirmedAlarm = undefined;
    // A superseded or failed write must never confirm a newer schedule.
    const alarm = this.confirmedAlarm = {};
    await this.ctx.storage.setAlarm(at);
    alarm.at = at;
  }
  save(before, r, type, { skipSchedule = false } = {}) {
    const ops = [];
    let message;
    const dirty = !before.id || ['PLAYER_UPDATED','PLAYER_REMOVED'].includes(type) ||
      before.hostId !== r.hostId || (r.status === 'waiting' && hostOnline(before) !== hostOnline(r)) || directoryStatus(before) !== directoryStatus(r);
    if (dirty) {
      r.dirty = crypto.randomUUID();
      if (!before.dirty || !(Number.isFinite(r.dirtyAt) && r.dirtyAt > 0)) {
        r.dirtyAt = Date.now() + DIRTY_COALESCE_MS;
      }
    }
    this.ctx.storage.transactionSync(() => {
      let hotChanged = false;
      for (const key of HOT_KEYS) {
        if (!(key in r)) continue;
        const diff = [];
        changes(before[key], r[key], [key], diff);
        if (!diff.length) continue;
        hotChanged = true;
        if (!['dirty','dirtyAt','botAt'].includes(key)) ops.push(...diff);
      }
      if (hotChanged || !this.hasHotRow) {
        this.putHot(r, { cleanLegacy: Boolean(this.hasLegacyHot) });
        this.hasHotRow = true;
      }
      for (const key of Object.keys(r)) {
        if (HOT_SET.has(key)) continue;
        const diff = [];
        if (key === 'messages' && before.messages) {
          if (before.messages.at(-1)?.id === r.messages.at(-1)?.id) continue;
          message = r.messages.at(-1);
          this.put(key, r[key]);
          continue;
        }
        changes(before[key], r[key], [key], diff);
        if (!diff.length) continue;
        // Skip persisting ephemeral presence fields; live WebSockets rebuild isOnline on cold wake.
        if (key === 'players' && type === 'PRESENCE_UPDATE' &&
            diff.every(([path]) => path.length === 3 && (path[2] === 'isOnline' || path[2] === 'lastSeen'))) {
          ops.push(...diff);
          continue;
        }
        this.put(key, r[key]);
        if (key !== 'cooldown') ops.push(...diff);
      }
    });
    this.cachedState = r;
    const scheduled = skipSchedule ? Promise.resolve() : this.schedule(r);
    if (ops.length || message) {
      const data = JSON.stringify({ type: type || 'ROOM_UPDATE', ops, message });
      for (const ws of this.ctx.getWebSockets()) {
        try {
          ws.send(data);
          if (r.bannedPlayers.includes(ws.deserializeAttachment()?.uid)) ws.close(4003, 'Kicked from room');
        } catch { /* An already closed peer is handled by webSocketClose. */ }
      }
    }
    return scheduled;
  }
  async fetch(request) {
    const id = new URL(request.url).pathname.split('/').pop();
    const uid = request.headers.get('X-Room-User');
    const a = request.method === 'POST' ? await request.json() : null;
    let before = this.read();
    try {
      if (!before.id && a?.type !== 'create') before = await this.restoreLegacy(id);
      if (a && before.archived) return Response.json({ error: 'This auction is archived and unavailable.', code: 'ROOM_ARCHIVED' }, { status: 410 });
      if (a?.type === 'create') {
        if (before.id) return Response.json({ error: 'Room code is taken.', code: 'ROOM_CODE_TAKEN' }, { status: 409 });
        const r = createRoom(id, uid, a, Date.now());
        await this.save({ players: [], currentAuction: {} }, r, 'ROOM_CREATED');
        return Response.json({ server: r.server });
      }
      if (!a && (!before.id || before.bannedPlayers.includes(uid))) {
        const [client, ws] = Object.values(new globalThis.WebSocketPair());
        this.ctx.acceptWebSocket(ws);
        ws.close(before.id ? 4003 : 4004, before.id ? 'Kicked from room' : before.archived ? 'Auction archived' : 'Room not found');
        return new Response(null, { status: 101, webSocket: client, headers: { 'Sec-WebSocket-Protocol': 'auction' } });
      }
      if (!before.id) return Response.json({ error: 'Room not found!' }, { status: 404 });
      if (before.bannedPlayers.includes(uid)) return Response.json({ error: 'You have been kicked from this room and cannot rejoin.' }, { status: 403 });
      if (a?.type === 'acquire-ai' || a?.type === 'release-ai') {
        if (before.hostId !== uid || before.status !== 'completed') {
          return Response.json({ error: 'Only the host can rate a completed auction.' }, { status: 403 });
        }
        this.sql.exec('CREATE TABLE IF NOT EXISTS ai_lease (slot INTEGER PRIMARY KEY, owner TEXT NOT NULL, expires INTEGER NOT NULL)');
        if (a.type === 'release-ai') {
          this.sql.exec('DELETE FROM ai_lease WHERE slot = 1 AND owner = ?', a.leaseId);
          return Response.json({ success: true });
        }
        const now = Date.now();
        const acquired = [...this.sql.exec(
          'INSERT INTO ai_lease VALUES (1, ?, ?) ON CONFLICT(slot) DO UPDATE SET owner = excluded.owner, expires = excluded.expires WHERE ai_lease.expires <= ? RETURNING slot',
          a.leaseId, now + 120000, now,
        )].length > 0;
        return acquired ? Response.json({ success: true }) : Response.json({ error: 'Squad analysis is already in progress. Try again shortly.' }, { status: 409 });
      }
      if (a?.type === 'summary') {
        const { id, hostId, hostName, status, auctionType, squadLimit, overseasLimit, players, settings } = before;
        return Response.json({ auction: { id, hostId, hostName, status, auctionType, squadLimit, overseasLimit, players, settings }, teams: before.roomTeams });
      }
      const r = structuredClone(before);
      if (a) {
        const type = command(r, uid, a, Date.now());
        const presenceChange = a.type === 'join' && this.ctx.getWebSockets(uid).length && presence(r, uid, true, Date.now());
        if (a.type === 'join' && !type && !presenceChange) await this.schedule(before);
        else await this.save(before, r, type);
        return Response.json({ server: r.server });
      }
      const [client, ws] = Object.values(new globalThis.WebSocketPair());
      this.ctx.acceptWebSocket(ws, [uid]);
      ws.serializeAttachment({ uid });
      const type = presence(r, uid, true, Date.now());
      if (type) await this.save(before, r, type);
      this.snapshot(ws, this.read());
      return new Response(null, { status: 101, webSocket: client, headers: { 'Sec-WebSocket-Protocol': 'auction' } });
    } catch (e) {
      return Response.json({ error: e.message }, { status: 400 });
    }
  }
  async restoreLegacy(id) {
    const db = this.env.DB;
    const [parts, records] = await db.batch([
      db.prepare('SELECT data,total FROM legacy_room_parts WHERE id=? ORDER BY part').bind(id),
      db.prepare('SELECT created_at, status FROM auctions WHERE id=?').bind(id),
    ]);
    const current = this.read();
    if (current.id) return current;
    if (records.results[0]?.status === 'archived') return { archived: true };
    if (!parts.results.length || parts.results.length !== parts.results[0].total) return current;
    const room = restoreRoomState(JSON.parse(parts.results.map(row => row.data).join('')), { importing: true });
    room.createdAt = records.results[0]?.created_at || Date.now();
    room.legacyImport = true;
    scheduleBot(room, Date.now());
    await this.save({players:[],currentAuction:{}}, room, 'ROOM_RESTORED');
    return this.read();
  }
  async webSocketMessage(ws, raw) {
    let requestId;
    try {
      if (typeof raw !== 'string' || raw.length > 12000) throw new Error('Invalid room message.');
      const a = JSON.parse(raw);
      requestId = a.requestId;
      const before = this.read();
      const uid = ws.deserializeAttachment().uid;
      if (before.bannedPlayers.includes(uid)) return ws.close(4003, 'Kicked from room');
      if (a.type === 'resync') return this.snapshot(ws, before);
      if (a.type === 'reaction') {
        if (before.status !== 'active' || !before.players.some(p => p.id === uid && p.team && !p.isBot)) {
          throw new Error('Only active room managers can react.');
        }
        if (typeof a.emoji !== 'string' || !Object.hasOwn(auctionReactions, a.emoji)) throw new Error('Invalid reaction.');
        const now = Date.now();
        const cooldowns = this.reactionCooldowns ??= new Map();
        if ((cooldowns.get(uid) ?? -Infinity) > now) throw new Error('Wait before reacting again.');
        cooldowns.set(uid, now + reactionCooldownMs);
        const message = JSON.stringify({ type: 'ROOM_REACTION', emoji: a.emoji });
        for (const peer of this.ctx.getWebSockets()) {
          if (peer.readyState !== 1 || before.bannedPlayers.includes(peer.deserializeAttachment()?.uid)) continue;
          try { peer.send(message); } catch { /* A peer may have disconnected. */ }
        }
        return ws.send(JSON.stringify({ type: 'ACK', requestId }));
      }
      if (a.type === 'chat') {
        const now = Date.now();
        // shortcut: in-memory cooldown resets on DO cold wake, upgrade to persisted stamp if abuse survives hibernation.
        const cooldowns = this.chatCooldowns ??= new Map();
        if ((cooldowns.get(uid) ?? -Infinity) > now) {
          throw new Error('Slow down — wait a second before sending another message.');
        }
        if (cooldowns.size >= 200) {
          for (const [k, exp] of cooldowns) if (exp <= now) cooldowns.delete(k);
          if (cooldowns.size >= 200) cooldowns.delete(cooldowns.keys().next().value);
        }
        cooldowns.set(uid, now + 1000);
      }
      const r = structuredClone(before);
      const type = command(r, uid, a, Date.now());
      if (type) await this.save(before, r, type);
      ws.send(JSON.stringify({ type: 'ACK', requestId }));
    } catch (e) {
      ws.send(JSON.stringify({ type: 'ACK', requestId, error: e.message }));
    }
  }
  async webSocketClose(ws) {
    const uid = ws.deserializeAttachment()?.uid;
    try { ws.close(); } catch {}
    if (!uid || this.ctx.getWebSockets(uid).some(peer => peer !== ws && peer.readyState === 1)) return;
    const before = this.read();
    const r = structuredClone(before);
    // After hibernation, hydratePresence() can mark the closing socket offline before this handler runs.
    const target = r.players.find(m => m.id === uid);
    if (target && !target.isOnline) {
      const prev = before.players.find(m => m.id === uid);
      if (prev) prev.isOnline = true;
      target.isOnline = true;
    }
    const type = presence(r, uid, false, Date.now());
    if (type) await this.save(before, r, type);
  }
  webSocketError(ws) { return this.webSocketClose(ws); }
  async alarm() {
    this.confirmedAlarm = undefined;
    const before = this.read({ handlingAlarm: true });
    if (!before.id) return;
    const now = Date.now();
    const r = structuredClone(before);
    const type = alarmRoom(r, now);
    const changed = Boolean(type) || r.botAt !== before.botAt || r.hostTransferAt !== before.hostTransferAt;
    if (changed) await this.save(before, r, type, { skipSchedule: Boolean(r.dirty) });
    if (r.dirty) {
      try { await this.mirror(r); }
      catch (error) {
        const latest = this.read();
        this.confirmedAlarm = undefined;
        await this.ctx.storage.setAlarm(Math.min(nextDeadline(latest), Date.now() + 5000));
        throw error;
      }
      const latest = this.read();
      if (latest.dirty === r.dirty) {
        if (latest.legacyImport) this.put('legacyImport', false);
        latest.dirty = null;
        latest.dirtyAt = null;
        if (this.cleanupEnabled() && ['completed', 'cancelled'].includes(latest.status) && !latest.cleanupAt) {
          latest.cleanupAt = Date.now() + this.cleanupRetentionMs();
          this.put('cleanupAt', latest.cleanupAt);
        }
        this.putHot(latest);
        this.cachedState = latest;
      }
      await this.schedule(latest);
    } else if (this.cleanupEnabled() && ['completed', 'cancelled'].includes(before.status) && !before.dirty &&
        Number.isFinite(before.cleanupAt) && now >= before.cleanupAt) {
      const hasOpenSocket = this.ctx.getWebSockets().some(ws => ws.readyState !== 2 && ws.readyState !== 3);
      if (hasOpenSocket || this.hasActiveAiLease(now)) {
        const nextAt = now + CLEANUP_DEFER_MS;
        before.cleanupAt = nextAt;
        this.put('cleanupAt', nextAt);
        this.cachedState = before;
        await this.schedule(before);
        return;
      }
      if (await this.verifyTerminalArchive(before)) {
        // Re-check mutable guards after the async D1 read so concurrent joins or AI leases win.
        const fresh = this.read({ handlingAlarm: true });
        const checkNow = Date.now();
        const socketNow = this.ctx.getWebSockets().some(ws => ws.readyState !== 2 && ws.readyState !== 3);
        if (!fresh.id || !['completed', 'cancelled'].includes(fresh.status) || fresh.dirty || socketNow || this.hasActiveAiLease(checkNow)) {
          if (fresh.id && !fresh.dirty) {
            const nextAt = checkNow + CLEANUP_DEFER_MS;
            fresh.cleanupAt = nextAt;
            this.put('cleanupAt', nextAt);
            this.cachedState = fresh;
            await this.schedule(fresh);
          }
          return;
        }
        this.cachedState = undefined;
        this.confirmedAlarm = undefined;
        await this.ctx.storage.deleteAll();
        return;
      }
      // Archive incomplete or missing in D1: never delete; clear cleanupAt so we do not loop.
      before.cleanupAt = null;
      this.put('cleanupAt', null);
      this.cachedState = before;
      await this.schedule(before);
    } else if (!changed) {
      await this.schedule(before);
    }
  }
  async mirror(r) {
    const db = this.env.DB;
    const status = directoryStatus(r);
    const terminal = ['completed','cancelled'].includes(status);
    const settings = r.status === 'completed' ? { ...r.settings, finalTeams: r.roomTeams } : r.settings;
    const stmts = [
      db.prepare(`INSERT OR IGNORE INTO auctions(id,auction_type,is_public,squad_limit,overseas_limit,created_at) VALUES(?,?,?,?,?,?)`)
        .bind(r.id,r.auctionType,+r.isPublic,r.squadLimit,r.overseasLimit,r.createdAt),
    ];
    stmts.push(db.prepare(`UPDATE auctions SET (status,host_online,players,settings,banned_players) =
        (v.status,v.online,v.players,v.settings,v.banned)
      FROM (SELECT ? AS status, ? AS online, ? AS players, ? AS settings, ? AS banned) AS v
      WHERE id=? AND created_at=? AND (auctions.status,host_online,auctions.players,auctions.settings,banned_players)
        IS NOT (v.status,v.online,v.players,v.settings,v.banned)`)
      .bind(status,+hostOnline(r),JSON.stringify(terminal ? r.players : r.players.filter(p => !p.isBot)),JSON.stringify(settings),JSON.stringify(r.bannedPlayers),r.id,r.createdAt));
    if (r.status === 'completed') stmts.push(...teamHistoryStatements(db, r.roomTeams));
    if (r.legacyImport) stmts.push(db.prepare('DELETE FROM legacy_room_parts WHERE id=?').bind(r.id));
    await db.batch(stmts);
  }
}

