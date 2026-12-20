import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoom, command, presence } from '../cloudflare/room.js';
import { openRoom } from '../src/lib/roomSocket.js';
import { auth } from '../src/lib/firebase.js';

const ALL_TEAMS = ['MI', 'CSK', 'RCB', 'KKR', 'SRH', 'RR', 'DC', 'PBKS', 'LSG', 'GT'];

test('simultaneous franchise selection: first user wins, second gets actionable error', () => {
  const r = createRoom('SIMT01', 'u1', { auctionType: 'mega', name: 'Host', team: 'MI', isPublic: true }, 1000);
  presence(r, 'u1', true, 1000);
  assert.equal(command(r, 'u2', { type: 'join', name: 'A', team: 'CSK' }, 1001), 'PLAYER_UPDATED');
  assert.throws(
    () => command(r, 'u3', { type: 'join', name: 'B', team: 'CSK' }, 1002),
    /This team is already taken\./
  );
  assert.equal(r.players.find(p => p.id === 'u2')?.team, 'CSK');
  assert.equal(r.players.find(p => p.id === 'u3'), undefined);
});

test('abandoned teamless users cannot block available franchises; 10 seated humans still enforce cap', () => {
  const r = createRoom('CAP001', 'u1', { auctionType: 'mega', name: 'Host', team: 'MI', isPublic: true }, 1000);
  presence(r, 'u1', true, 1000);
  // 9 abandoned teamless visitors (offline, no team selected)
  for (let i = 2; i <= 10; i++) {
    command(r, `ghost${i}`, { type: 'join', name: `G${i}`, team: '' }, 1000 + i);
    presence(r, `ghost${i}`, false, 1000 + i);
  }
  assert.equal(r.players.length, 10);
  // A real user picking CSK must still succeed despite 9 abandoned teamless entries!
  assert.equal(command(r, 'real2', { type: 'join', name: 'Real2', team: 'CSK' }, 2000), 'PLAYER_UPDATED');
  assert.equal(r.players.find(p => p.id === 'real2')?.team, 'CSK');

  // Fill remaining 8 franchises with seated humans (total 10 seated)
  for (let i = 2; i < ALL_TEAMS.length; i++) {
    command(r, `seated${i}`, { type: 'join', name: `S${i}`, team: ALL_TEAMS[i] }, 2100 + i);
  }
  assert.equal(r.players.filter(p => p.team).length, 10);
  assert.throws(
    () => command(r, 'late', { type: 'join', name: 'Late', team: 'MI' }, 3000),
    /This lobby is full\./
  );
});

test('rejoining with an already reserved team preserves team and host ownership across temporary disconnect', () => {
  const r = createRoom('RSV001', 'host', { auctionType: 'mini', name: 'Host', team: 'MI', isPublic: true }, 1000);
  presence(r, 'host', true, 1000);
  command(r, 'guest', { type: 'join', name: 'Guest', team: 'CSK' }, 1005);
  presence(r, 'guest', true, 1005);

  // Guest temporarily disconnects — team must stay reserved
  presence(r, 'guest', false, 1010);
  assert.equal(r.players.find(p => p.id === 'guest')?.team, 'CSK');
  assert.equal(r.hostId, 'host');
  // Duplicate join with same reserved team is idempotent (returns undefined -> no write)
  assert.equal(command(r, 'guest', { type: 'join', name: 'Guest', team: 'CSK' }, 1020), undefined);
  presence(r, 'guest', true, 1020);
  assert.equal(r.players.find(p => p.id === 'guest')?.team, 'CSK');
  assert.equal(r.hostId, 'host');
});

test('public vs private auction start and bot rules remain intact', () => {
  const pub = createRoom('PUB001', 'host', { auctionType: 'mega', name: 'Host', team: 'MI', isPublic: true }, 1000);
  presence(pub, 'host', true, 1000);
  assert.throws(() => command(pub, 'host', { type: 'fill' }, 1001), /private rooms/i);
  assert.throws(() => command(pub, 'host', { type: 'start' }, 1002), /at least 2 teams/i);
  command(pub, 'guest', { type: 'join', name: 'Guest', team: 'CSK' }, 1003);
  assert.equal(command(pub, 'host', { type: 'start' }, 1004), 'AUCTION_STATUS');
  assert.equal(pub.status, 'active');

  const priv = createRoom('PRV001', 'host', { auctionType: 'mega', name: 'Host', team: 'MI', isPublic: false }, 1000);
  presence(priv, 'host', true, 1000);
  assert.equal(command(priv, 'host', { type: 'fill' }, 1001), 'BOT_ADDED');
  assert.equal(command(priv, 'host', { type: 'start' }, 1002), 'AUCTION_STATUS');
  assert.equal(priv.status, 'active');
});

test('openRoom reconnects after mobile pagehide/pageshow (non-persisted), tab switch, and online without duplicate sockets', async () => {
  const listeners = new Map();
  const sockets = [];
  const origWindow = globalThis.window;
  const origDocument = globalThis.document;
  const origWS = globalThis.WebSocket;
  const origAuthStateReady = auth.authStateReady;
  const origCurrentUser = Object.getOwnPropertyDescriptor(auth, 'currentUser');

  const add = (map, type, fn) => {
    if (!map.has(type)) map.set(type, new Set());
    map.get(type).add(fn);
  };
  const del = (map, type, fn) => map.get(type)?.delete(fn);
  const emit = (map, type, event = {}) => { for (const fn of map.get(type) || []) fn(event); };
  const docListeners = new Map();

  class FakeWS {
    static OPEN = 1;
    static CONNECTING = 0;
    static CLOSED = 3;
    constructor(url) {
      this.url = url;
      this.readyState = FakeWS.OPEN;
      this.closed = false;
      sockets.push(this);
    }
    send() {}
    close() {
      this.readyState = FakeWS.CLOSED;
      this.closed = true;
    }
  }

  globalThis.window = {
    location: { origin: 'https://crickauction.in' },
    addEventListener: (t, fn) => add(listeners, t, fn),
    removeEventListener: (t, fn) => del(listeners, t, fn),
  };
  globalThis.document = {
    visibilityState: 'visible',
    addEventListener: (t, fn) => add(docListeners, t, fn),
    removeEventListener: (t, fn) => del(docListeners, t, fn),
  };
  globalThis.WebSocket = FakeWS;
  auth.authStateReady = () => Promise.resolve();
  Object.defineProperty(auth, 'currentUser', {
    configurable: true,
    value: { uid: 'u1', getIdToken: () => Promise.resolve('jwt-token') },
  });

  const flush = () => new Promise(r => setTimeout(r, 0));

  try {
    let closes = 0;
    const conn = openRoom('ABC123', () => {}, () => { closes++; });
    await flush();
    assert.equal(sockets.length, 1);

    // Simulate mobile pagehide -> pageshow with persisted: false (previous bug left closed=true forever!)
    emit(listeners, 'pagehide');
    assert.equal(sockets[0].closed, true);
    emit(listeners, 'pageshow', { persisted: false });
    // Firing visibilitychange + online right after must NOT open duplicate sockets!
    emit(docListeners, 'visibilitychange');
    emit(listeners, 'online');
    await flush();
    assert.equal(sockets.length, 2, 'must reconnect exactly once after pagehide/pageshow');

    // Simulate temporary non-terminal disconnect + online recovery
    sockets[1].onclose({ code: 1006, reason: '' });
    assert.equal(closes, 1);
    emit(listeners, 'online');
    emit(listeners, 'online');
    await flush();
    assert.equal(sockets.length, 3, 'online event must reconnect once without duplicate sockets');

    // Simulate terminal close (4003 kicked): subsequent resume/online must NOT reconnect!
    sockets[2].onclose({ code: 4003, reason: 'Kicked' });
    emit(listeners, 'pageshow', { persisted: true });
    emit(docListeners, 'visibilitychange');
    emit(listeners, 'online');
    await flush();
    assert.equal(sockets.length, 3, 'must never reconnect after terminal close');

    conn.close();
  } finally {
    globalThis.window = origWindow;
    globalThis.document = origDocument;
    globalThis.WebSocket = origWS;
    auth.authStateReady = origAuthStateReady;
    if (origCurrentUser) Object.defineProperty(auth, 'currentUser', origCurrentUser);
    else delete auth.currentUser;
  }
});

