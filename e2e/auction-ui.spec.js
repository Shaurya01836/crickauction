import { test, expect } from '@playwright/test';

const APP_URL = globalThis.process?.env.E2E_APP_URL || 'http://127.0.0.1:5173';
const AUTH_URL = globalThis.process?.env.E2E_AUTH_EMULATOR_URL || 'http://127.0.0.1:9099';
const WORKER_URL = globalThis.process?.env.E2E_WORKER_URL || 'http://127.0.0.1:8787';

async function getCurrentIdToken(page) {
  return page.evaluate(async () => {
    const open = () => new Promise((res, rej) => {
      const req = indexedDB.open('firebaseLocalStorageDb');
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    });
    const db = await open();
    const tx = db.transaction('firebaseLocalStorage', 'readonly');
    const store = tx.objectStore('firebaseLocalStorage');
    const rows = await new Promise((res, rej) => {
      const r = store.getAll();
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const entry = rows.find(r => r?.value?.stsTokenManager?.accessToken);
    return entry ? { uid: entry.value.uid, token: entry.value.stsTokenManager.accessToken } : null;
  });
}

async function signInGuestViaUI(page, name) {
  await page.getByRole('button', { name: /Join as Guest/i }).click();
  const input = page.locator('form input[type="text"]').first();
  await input.fill(name);
  await input.press('Enter');
  for (let i = 0; i < 40; i++) {
    const auth = await getCurrentIdToken(page).catch(() => null);
    if (auth?.token) return auth;
    await page.waitForTimeout(200);
  }
  throw new Error(`Timed out waiting for guest sign-in for ${name}`);
}

async function apiPost(roomCode, token, body) {
  const res = await fetch(`${WORKER_URL}/api/room/${roomCode}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: APP_URL, Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}

test('critical-path React UI: create, join, start, bid, guest & host reload recovery', async ({ browser }) => {
  test.setTimeout(60_000);
  const roomCode = 'UI' + Math.random().toString(36).slice(2, 6).toUpperCase();

  const ctxHost = await browser.newContext();
  const ctxG1 = await browser.newContext();
  const ctxG2 = await browser.newContext();
  const [pHost, pG1, pG2] = await Promise.all([ctxHost.newPage(), ctxG1.newPage(), ctxG2.newPage()]);

  try {
    // 1. Open real React app in 3 contexts and sign in via the actual Join as Guest UI.
    await Promise.all([pHost.goto(APP_URL), pG1.goto(APP_URL), pG2.goto(APP_URL)]);
    const [hostAuth, g1Auth, g2Auth] = await Promise.all([
      signInGuestViaUI(pHost, 'HostUI'),
      signInGuestViaUI(pG1, 'Guest1UI'),
      signInGuestViaUI(pG2, 'Guest2UI'),
    ]);
    expect(AUTH_URL).toContain('127.0.0.1');

    // Seed room with the 3 real UI-authenticated UIDs, then navigate all 3 contexts into the real Lobby UI.
    expect((await apiPost(roomCode, hostAuth.token, { type: 'create', name: 'HostUI', team: 'CSK', auctionType: 'mega' })).status).toBe(200);
    await pHost.goto(`${APP_URL}/lobby/${roomCode}`);
    await expect(pHost.getByRole('button', { name: /Start Auction/i })).toBeVisible({ timeout: 15_000 });

    expect((await apiPost(roomCode, g1Auth.token, { type: 'join', name: 'Guest1UI', team: 'MI' })).status).toBe(200);
    expect((await apiPost(roomCode, g2Auth.token, { type: 'join', name: 'Guest2UI', team: 'RCB' })).status).toBe(200);
    await Promise.all([pG1.goto(`${APP_URL}/lobby/${roomCode}`), pG2.goto(`${APP_URL}/lobby/${roomCode}`)]);

    // 2. Host clicks the actual Start Auction button.
    await pHost.getByRole('button', { name: /Start Auction/i }).click();

    // All 3 contexts navigate to real AuctionRoom UI.
    const bidBtnG1 = pG1.getByRole('button', { name: /PLACE BID:/i });
    await expect(bidBtnG1).toBeVisible({ timeout: 15_000 });
    await expect(pHost.getByRole('button', { name: /PLACE BID:/i })).toBeVisible({ timeout: 15_000 });
    await expect(pG2.getByRole('button', { name: /PLACE BID:/i })).toBeVisible({ timeout: 15_000 });

    const playerName = (await pG1.locator('h2').first().innerText()).trim();
    expect(playerName.length).toBeGreaterThan(0);

    // 3. Guest 1 places a bid via the actual React bidding button.
    await bidBtnG1.click();
    await expect(pG1.getByRole('button', { name: /LEADING BIDDER/i })).toBeVisible({ timeout: 10_000 });

    // 4. Guest 1 reloads browser tab -> real AuctionRoom reconnects & restores authoritative state.
    await pG1.reload();
    await expect(pG1.getByRole('button', { name: /LEADING BIDDER/i })).toBeVisible({ timeout: 15_000 });
    await expect(pG1.locator('h2').first()).toContainText(playerName);

    // 5. Bidding remains functional after reconnection (Guest 2 outbids Guest 1).
    await pG2.getByRole('button', { name: /PLACE BID:/i }).click();
    await expect(pG2.getByRole('button', { name: /LEADING BIDDER/i })).toBeVisible({ timeout: 10_000 });
    await expect(pG1.getByRole('button', { name: /PLACE BID:/i })).toBeVisible({ timeout: 10_000 });

    // 6. Host reloads browser tab -> recovers with matching player name while Guest 2 remains leading.
    await pHost.reload();
    await expect(pHost.getByRole('button', { name: /PLACE BID:/i })).toBeVisible({ timeout: 15_000 });
    await expect(pG2.getByRole('button', { name: /LEADING BIDDER/i })).toBeVisible({ timeout: 10_000 });
    await expect(pHost.locator('h2').first()).toContainText(playerName);

    // 7. All 3 click the actual PASS button to finalize the sale via React UI.
    await Promise.all([
      pHost.getByRole('button', { name: /PASS/i }).click(),
      pG1.getByRole('button', { name: /PASS/i }).click(),
      pG2.getByRole('button', { name: /PASS/i }).click(),
    ]);
    await expect(pG2.getByText('SOLD', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
    await expect(pHost.getByText('SOLD', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
  } finally {
    await Promise.all([ctxHost.close(), ctxG1.close(), ctxG2.close()]);
  }
});

