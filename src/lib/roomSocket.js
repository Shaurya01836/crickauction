import { auth } from './firebase.js';
import { trimMessages } from './auctionRules.js';

export function roomUrl(roomId, socket = false) {
  if (!/^[A-Z0-9]{1,12}$/.test(roomId)) throw new Error('Invalid online room code.');
  const url = new URL('/' + (socket ? 'ws' : 'api') + '/room/' + roomId, import.meta.env?.VITE_DIRECTORY_API_URL || window.location.origin);
  if (socket) url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url;
}
const token = async () => {
  await auth.authStateReady();
  if (!auth.currentUser) throw new Error('Please sign in again.');
  return auth.currentUser.getIdToken();
};
export async function roomRequest(id, action) {
  const url = roomUrl(id);
  const response = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json' }, body: JSON.stringify(action) });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error), { code: result.code });
  return result;
}
function apply(obj, path, index, op) {
  const next = Array.isArray(obj) ? [...obj] : { ...obj };
  const key = path[index];
  if (index + 1 < path.length) next[key] = apply(next[key], path, index + 1, op);
  else if (op.length === 1) delete next[key];
  else next[key] = op[1];
  return next;
}
export function joinOnFirstSnapshot(uid, join) {
  let checked = false;
  return room => {
    if (checked) return;
    checked = true;
    if (!room.players.some(player => player.id === uid) && !room.bannedPlayers.includes(uid)) join();
  };
}
function bidSuperseded(live, bid) {
  return live.playerId !== bid.expectedPlayerId || live.status !== 'bidding' ||
    (Number.isFinite(bid.amount) && live.currentBid >= bid.amount);
}
export function openRoom(id, onState, onClose, onSnapshot, onReaction, onSuspend) {
  const url = roomUrl(id, true);
  let ws, timer, room, disposed = false, paused = false, terminated = false, tries = 0, offset = 0;
  const pending = new Map();
  let generation = 0;
  function take(requestId) {
    const entry = pending.get(requestId);
    if (entry?.timer != null) clearTimeout(entry.timer);
    pending.delete(requestId);
    return entry;
  }
  function rejectPending() {
    for (const key of pending.keys()) take(key).reject(new Error('Disconnected. Check the latest room state.'));
  }
  function publish(snapshot = false) {
    onState(room);
    const live = room.currentAuction;
    // The room broadcasts the winning price before sending individual acknowledgements.
    for (const [key, p] of pending) {
      if (!p.bid) continue;
      if (live && bidSuperseded(live, p.bid)) {
        take(key).resolve({ currentAuction: live });
      } else if (snapshot && p.resync) {
        take(key).reject(new Error('Bid unconfirmed. Check the current price before bidding again.'));
      }
    }
  }
  function checkBid(socket, requestId) {
    const p = pending.get(requestId);
    if (!p || socket !== ws) return;
    if (!p.resync && socket.readyState === WebSocket.OPEN) {
      try {
        // Ask for state once. Never replay a bid whose outcome is unknown.
        socket.send(JSON.stringify({ type: 'resync' }));
        p.resync = true;
        p.timer = setTimeout(() => checkBid(socket, requestId), 3000);
        return;
      } catch { /* Recover through the normal reconnect path. */ }
    }
    ws = undefined;
    socket.close();
    disconnected('Bid confirmation timed out.', false);
  }
  function disconnected(reason, terminal) {
    rejectPending();
    room = null;
    if (terminal) terminated = true;
    if (disposed || paused) return;
    onClose(reason, terminal);
    if (!terminal) {
      clearTimeout(timer);
      timer = setTimeout(connect, Math.min(15000, 400 * 2 ** tries++) + Math.random() * 250);
    }
  }
  async function connect() {
    if (disposed || paused || terminated) return;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
    const attempt = ++generation;
    try {
      const jwt = await token();
      if (disposed || paused || terminated || attempt !== generation) return;
      const socket = ws = new WebSocket(url, ['auction', jwt]);
      socket.onmessage = ({data}) => {
        if (disposed || paused || socket !== ws) return;
        const msg = JSON.parse(data);
        if (msg.type === 'ACK') {
          const p = take(msg.requestId);
          if (msg.error) p?.reject(new Error(msg.error));
          else p?.resolve();
        } else if (msg.type === 'ROOM_REACTION') {
          onReaction?.(msg.emoji);
        } else if (msg.type === 'ROOM_SNAPSHOT') {
          tries = 0;
          // The server timestamps the snapshot after connection setup. Don't count setup against the lot.
          if (!room) offset = msg.serverNow - Date.now();
          room = msg.room;
          publish(true);
          onSnapshot?.(room);
        } else if (room && msg.ops) {
          for (const op of msg.ops) room = apply(room, op[0], 0, op);
          if (msg.message && !room.messages.some(entry => entry.id === msg.message.id)) {
            room = { ...room, messages: trimMessages([...room.messages, msg.message]) };
          }
          publish();
        }
      };
      socket.onclose = e => {
        if (disposed || paused || socket !== ws) return;
        ws = undefined;
        disconnected(e.reason, [4003,4004].includes(e.code));
      };
    } catch (e) {
      if (!disposed && !paused && attempt === generation) disconnected(e.message, false);
    }
  }
  const hide = () => {
    if (!disposed && !terminated) onSuspend?.();
    paused = true;
    generation++;
    clearTimeout(timer);
    const previous = ws;
    ws = undefined;
    previous?.close();
    room = null;
    rejectPending();
  };
  const resume = () => {
    if (disposed || terminated) return;
    paused = false;
    if (!ws || (ws.readyState !== WebSocket.OPEN && ws.readyState !== WebSocket.CONNECTING)) {
      clearTimeout(timer);
      tries = 0;
      connect();
    }
  };
  const onVisibility = () => {
    if (document.visibilityState === 'visible') resume();
  };
  const doc = typeof document !== 'undefined' ? document : undefined;
  window.addEventListener('pagehide', hide);
  window.addEventListener('pageshow', resume);
  window.addEventListener('online', resume);
  doc?.addEventListener('visibilitychange', onVisibility);
  connect();
  return {
    id, now: () => Date.now() + offset,
    send(action) {
      if (!room || ws?.readyState !== WebSocket.OPEN) return Promise.reject(new Error('Reconnecting to the auction.'));
      const live = room.currentAuction;
      if (action.type === 'bid' && live && bidSuperseded(live, action)) {
        return Promise.resolve({ currentAuction: live });
      }
      const requestId = crypto.randomUUID();
      const socket = ws;
      return new Promise((resolve, reject) => {
        const entry = { resolve, reject };
        socket.send(JSON.stringify({ ...action, requestId }));
        if (action.type === 'bid') {
          entry.bid = action;
          entry.timer = setTimeout(() => checkBid(socket, requestId), 4000);
        }
        pending.set(requestId, entry);
      });
    },
    close() {
      disposed = true;
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', resume);
      window.removeEventListener('online', resume);
      doc?.removeEventListener('visibilitychange', onVisibility);
      hide();
    },
  };
}

