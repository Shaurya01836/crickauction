import { test, expect } from '@playwright/test';

const AUTH_URL = globalThis.process?.env.E2E_AUTH_EMULATOR_URL || 'http://127.0.0.1:9099';
const WORKER_URL = globalThis.process?.env.E2E_WORKER_URL || 'http://127.0.0.1:8787';
const WS_URL = WORKER_URL.replace(/^http/, 'ws');

async function signInAnonEmulator() {
  const res = await fetch(`${AUTH_URL}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-e2e-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ returnSecureToken: true }),
  });
  if (!res.ok) throw new Error(`Auth emulator signUp failed: ${res.status} ${await res.text()}`);
  const data = await res.json();
  return { uid: data.localId, idToken: data.idToken };
}

async function roomPost(roomCode, idToken, body) {
  const res = await fetch(`${WORKER_URL}/api/room/${roomCode}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Origin': 'http://127.0.0.1:5173',
      'Authorization': `Bearer ${idToken}`,
    },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}

// Opens a real browser-context WebSocket to the local Durable Object.
async function openRoomSocket(page, roomCode, idToken, key) {
  await page.evaluate(({ wsUrl, code, token, slot }) => {
    window.__e2eSockets = window.__e2eSockets || {};
    window.__e2eSnapshots = window.__e2eSnapshots || {};
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`${wsUrl}/ws/room/${code}`, ['auction', token]);
      window.__e2eSockets[slot] = ws;
      ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'ROOM_SNAPSHOT') {
          window.__e2eSnapshots[slot] = msg.room;
          if (window.__e2eSnapResolve?.[slot]) {
            window.__e2eSnapResolve[slot](msg.room);
            delete window.__e2eSnapResolve[slot];
          }
          resolve(msg.room);
        }
        if (msg.type === 'ACK' && window.__e2eAckResolve?.[msg.requestId]) {
          window.__e2eAckResolve[msg.requestId](msg);
          delete window.__e2eAckResolve[msg.requestId];
        }
      };
      ws.onclose = (ev) => reject(new Error(`WebSocket closed code=${ev.code} reason=${ev.reason}`));
      ws.onerror = () => {};
      setTimeout(() => reject(new Error('Timed out waiting for ROOM_SNAPSHOT')), 8000);
    });
  }, { wsUrl: WS_URL, code: roomCode, token: idToken, slot: key });
}

async function sendWs(page, slot, payload) {
  return page.evaluate(({ s, body }) => new Promise((resolve, reject) => {
    window.__e2eAckResolve = window.__e2eAckResolve || {};
    const requestId = crypto.randomUUID();
    window.__e2eAckResolve[requestId] = resolve;
    window.__e2eSockets[s].send(JSON.stringify({ ...body, requestId }));
    setTimeout(() => reject(new Error(`ACK timeout for ${body.type}`)), 5000);
  }), { s: slot, body: payload });
}

async function resyncRoom(page, slot) {
  return page.evaluate((s) => new Promise((resolve, reject) => {
    window.__e2eSnapResolve = window.__e2eSnapResolve || {};
    window.__e2eSnapResolve[s] = resolve;
    window.__e2eSockets[s].send(JSON.stringify({ type: 'resync', requestId: crypto.randomUUID() }));
    setTimeout(() => reject(new Error('ROOM_SNAPSHOT timeout')), 5000);
  }), slot);
}

test('3 independent browser contexts: auth emulator, bidding, participant/leader/host disconnect & pause/resume recovery', async ({ browser }) => {
  const roomCode = 'E2E' + Math.random().toString(36).slice(2, 7).toUpperCase();
  const [hostAuth, g1Auth, g2Auth] = await Promise.all([
    signInAnonEmulator(),
    signInAnonEmulator(),
    signInAnonEmulator(),
  ]);

  const ctxHost = await browser.newContext();
  const ctxG1 = await browser.newContext();
  const ctxG2 = await browser.newContext();
  const [pHost, pG1, pG2] = await Promise.all([ctxHost.newPage(), ctxG1.newPage(), ctxG2.newPage()]);
  // Navigate to the local Worker origin so browser WebSocket sends an allowed loopback Origin.
  await Promise.all([pHost, pG1, pG2].map(p => p.goto(`${WORKER_URL}/health`)));

  try {
    // Host creates room, guests join via real Worker HTTP + DO.
    const created = await roomPost(roomCode, hostAuth.idToken, { type: 'create', name: 'Host', team: 'CSK', auctionType: 'mega' });
    expect(created.status).toBe(200);
    expect((await roomPost(roomCode, g1Auth.idToken, { type: 'join', name: 'Guest1', team: 'MI' })).status).toBe(200);
    expect((await roomPost(roomCode, g2Auth.idToken, { type: 'join', name: 'Guest2', team: 'RCB' })).status).toBe(200);

    // Connect host first so waiting-room host transfer doesn't promote a guest while host is offline.
    await openRoomSocket(pHost, roomCode, hostAuth.idToken, 'main');
    await Promise.all([
      openRoomSocket(pG1, roomCode, g1Auth.idToken, 'main'),
      openRoomSocket(pG2, roomCode, g2Auth.idToken, 'main'),
    ]);

    // Host starts auction.
    const startAck = await sendWs(pHost, 'main', { type: 'start' });
    expect(startAck.error).toBeUndefined();

    // Resync to capture active lot.
    const started = await resyncRoom(pG1, 'main');
    expect(started.status).toBe('active');
    expect(started.currentAuction.status).toBe('bidding');
    expect(started.players.length).toBe(3);

    const lotId = started.currentAuction.playerId;

    // Guest 1 places bid -> becomes highest bidder.
    const bidAck = await sendWs(pG1, 'main', { type: 'bid', expectedPlayerId: lotId });
    expect(bidAck.error).toBeUndefined();

    // 1. Normal participant (Guest 2) disconnects & reconnects -> auction stays bidding.
    await pG2.evaluate(() => window.__e2eSockets.main.close());
    await openRoomSocket(pG2, roomCode, g2Auth.idToken, 'reconnected');
    const afterG2 = await pG2.evaluate(() => window.__e2eSnapshots.reconnected);
    expect(afterG2.currentAuction.status).toBe('bidding');
    expect(afterG2.currentAuction.highBidderId).toBe(g1Auth.uid);
    expect(afterG2.players.length).toBe(3);

    // 2. Highest bidder (Guest 1) disconnects & reconnects -> bid & leader preserved.
    await pG1.evaluate(() => window.__e2eSockets.main.close());
    await openRoomSocket(pG1, roomCode, g1Auth.idToken, 'reconnected');
    const afterG1 = await pG1.evaluate(() => window.__e2eSnapshots.reconnected);
    expect(afterG1.currentAuction.status).toBe('bidding');
    expect(afterG1.currentAuction.highBidderId).toBe(g1Auth.uid);
    expect(afterG1.currentAuction.playerId).toBe(lotId);
    expect(afterG1.players.length).toBe(3);

    // 3. Host disconnects -> intentional pause preserves bid & remainingMs.
    await pHost.evaluate(() => window.__e2eSockets.main.close());
    await new Promise(r => setTimeout(r, 300));
    const paused = await resyncRoom(pG1, 'reconnected');
    expect(paused.currentAuction.status).toBe('paused');
    expect(paused.currentAuction.highBidderId).toBe(g1Auth.uid);
    expect(paused.currentAuction.remainingMs).toBeGreaterThan(0);

    // Host reconnects -> auction resumes cleanly with preserved bid & zero duplicates.
    await openRoomSocket(pHost, roomCode, hostAuth.idToken, 'reconnected');
    const resumed = await pHost.evaluate(() => window.__e2eSnapshots.reconnected);
    expect(resumed.currentAuction.status).toBe('bidding');
    expect(resumed.currentAuction.highBidderId).toBe(g1Auth.uid);
    expect(resumed.currentAuction.playerId).toBe(lotId);
    expect(resumed.hostId).toBe(hostAuth.uid);
    expect(resumed.players.length).toBe(3);

    // 4. All 3 humans pass so lot finalizes as sold while host briefly disconnects & reconnects.
    await Promise.all([
      sendWs(pHost, 'reconnected', { type: 'pass', expectedPlayerId: lotId, expectedStatus: 'bidding' }),
      sendWs(pG1, 'reconnected', { type: 'pass', expectedPlayerId: lotId, expectedStatus: 'bidding' }),
      sendWs(pG2, 'reconnected', { type: 'pass', expectedPlayerId: lotId, expectedStatus: 'bidding' }),
    ]);
    await pHost.evaluate(() => window.__e2eSockets.reconnected.close());
    await openRoomSocket(pHost, roomCode, hostAuth.idToken, 'afterSale');
    const soldSnap = await pHost.evaluate(() => window.__e2eSnapshots.afterSale);
    expect(soldSnap.currentAuction.status).toBe('sold');
    const buyerTeam = soldSnap.roomTeams.find(t => t.userId === g1Auth.uid);
    expect(buyerTeam.squad.filter(p => p.id === lotId).length).toBe(1);
    expect(buyerTeam.budgetRemaining).toBe(120 - soldSnap.currentAuction.currentBid);
    expect(soldSnap.players.length).toBe(3);

    // 5. Simulate mid-auction browser reload recovery for Guest 1 (new WS + authoritative snapshot).
    await pG1.reload();
    await openRoomSocket(pG1, roomCode, g1Auth.idToken, 'postReload');
    const postReload = await pG1.evaluate(() => window.__e2eSnapshots.postReload);
    expect(postReload.currentAuction.status).toBe('sold');
    expect(postReload.roomTeams.find(t => t.userId === g1Auth.uid).squad.filter(p => p.id === lotId).length).toBe(1);
    expect(postReload.players.length).toBe(3);
  } finally {
    await Promise.all([ctxHost.close(), ctxG1.close(), ctxG2.close()]);
  }
});

