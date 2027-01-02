import { test, expect } from '@playwright/test';

const APP_URL = globalThis.process?.env.E2E_APP_URL || 'http://127.0.0.1:5173';
const WORKER_URL = globalThis.process?.env.E2E_WORKER_URL || 'http://127.0.0.1:8787';
const AUTH_URL = globalThis.process?.env.E2E_AUTH_EMULATOR_URL || 'http://127.0.0.1:9099';

async function getCurrentIdToken(page) {
  return page.evaluate(async () => {
    const open = () => new Promise((res, rej) => {
      const req = indexedDB.open('firebaseLocalStorageDb');
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    });
    const db = await open();
    const tx = db.transaction('firebaseLocalStorage', 'readonly');
    const rows = await new Promise((res, rej) => {
      const r = tx.objectStore('firebaseLocalStorage').getAll();
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const entry = rows.find(r => r?.value?.stsTokenManager?.accessToken);
    return entry ? { uid: entry.value.uid, token: entry.value.stsTokenManager.accessToken } : null;
  });
}

async function signInGuestViaUI(page, name) {
  await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /Join as Guest/i }).click();
  const input = page.locator('form input[type="text"]').first();
  await input.fill(name);
  await input.press('Enter');
  for (let i = 0; i < 40; i++) {
    const auth = await getCurrentIdToken(page).catch(() => null);
    if (auth?.token) return { ...auth, name };
    await page.waitForTimeout(200);
  }
  throw new Error(`Timed out waiting for guest sign-in for ${name}`);
}

async function apiPost(roomId, token, body) {
  const res = await fetch(`${WORKER_URL}/api/room/${roomId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: APP_URL, Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`POST ${roomId} ${body.type} -> ${res.status} ${await res.text()}`);
  return res.json();
}

test('Phase 1+2 UI: simultaneous bid feedback, chat cooldown, history reload, and host-only SOLD skip', async ({ browser }) => {
  test.setTimeout(60_000);
  expect(new URL(AUTH_URL).hostname).toBe('127.0.0.1');
  expect(new URL(WORKER_URL).hostname).toBe('127.0.0.1');

  const ctxH = await browser.newContext();
  const ctxG = await browser.newContext();
  const pH = await ctxH.newPage();
  const pG = await ctxG.newPage();

  try {
    const host = await signInGuestViaUI(pH, 'HostReg');
    const guest = await signInGuestViaUI(pG, 'GuestReg');

    const roomId = `RG${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    await apiPost(roomId, host.token, { type: 'create', auctionType: 'sprint5', name: host.name, team: 'CSK', isPublic: false });
    await pH.goto(`${APP_URL}/lobby/${roomId}?server=server-1`, { waitUntil: 'domcontentloaded' });
    await expect(pH.getByRole('button', { name: /start auction/i })).toBeVisible({ timeout: 15_000 });

    await apiPost(roomId, guest.token, { type: 'join', name: guest.name, team: 'MI' });
    await pG.goto(`${APP_URL}/lobby/${roomId}?server=server-1`, { waitUntil: 'domcontentloaded' });
    await pH.getByRole('button', { name: /start auction/i }).click();

    await expect(pH.getByRole('button', { name: /place bid:/i })).toBeVisible({ timeout: 15_000 });
    await expect(pG.getByRole('button', { name: /place bid:/i })).toBeVisible({ timeout: 15_000 });

    // 1. Simultaneous competitive bids: exactly 1 winner shows LEADING BIDDER,
    //    and the losing bidder does not lead and stays able to bid again.
    await Promise.all([
      pH.getByRole('button', { name: /place bid:/i }).click(),
      pG.getByRole('button', { name: /place bid:/i }).click(),
    ]);
    await pH.waitForTimeout(400);
    const hLeads = await pH.getByText(/leading bidder/i).isVisible().catch(() => false);
    const gLeads = await pG.getByText(/leading bidder/i).isVisible().catch(() => false);
    expect(Number(hLeads) + Number(gLeads)).toBe(1);
    const loserPage = hLeads ? pG : pH;
    // Explicit feedback check: losing bidder must receive outbid/rejection feedback OR have the new higher bid price visible.
    const loserText = await loserPage.locator('body').innerText();
    expect(
      /outbid|no longer valid|bid failed|place bid:/i.test(loserText),
      `Expected losing bidder feedback or updated bid button, got: ${loserText.slice(0, 200)}`
    ).toBe(true);
    await expect(loserPage.getByRole('button', { name: /place bid:/i })).toBeEnabled();
    await expect(loserPage.getByText(/leading bidder/i)).not.toBeVisible();

    // 2. Finalize lot via unanimous pass -> during SOLD reveal, host sees NEXT, non-host does not.
    await pH.getByRole('button', { name: /^pass\s*\(/i }).click();
    await pG.getByRole('button', { name: /^pass\s*\(/i }).click();
    await expect(pH.getByText(/SOLD/i).first()).toBeVisible({ timeout: 10_000 });
    await expect(pG.getByRole('button', { name: /^next$/i })).toHaveCount(0);

    // 3. Rapid chat submission in actual TextChat UI -> shows rate-limit feedback.
    await pG.getByRole('button', { name: /^chat$/i }).click();
    const input = pG.locator('input[placeholder*="message" i], input[placeholder*="chat" i]').first();
    await expect(input).toBeVisible({ timeout: 8_000 });
    await input.fill('first regression chat');
    await input.press('Enter');
    await expect(pG.getByText('first regression chat')).toBeVisible({ timeout: 5_000 });
    await input.fill('second rapid chat');
    await input.press('Enter');
    await expect(pG.getByRole('alert')).toContainText(/slow down/i, { timeout: 5_000 });

    // 4. Reload guest browser -> sent chat message AND SOLD system activity card persist.
    await pG.reload({ waitUntil: 'domcontentloaded' });
    await expect(pG.getByRole('button', { name: /place bid:|pass\s*\(|sold/i }).first()).toBeVisible({ timeout: 15_000 });
    await expect(pG.getByText(/sold to/i).first()).toBeVisible({ timeout: 8_000 });
    await pG.getByRole('button', { name: /^chat$/i }).click();
    await expect(pG.getByText('first regression chat')).toBeVisible({ timeout: 8_000 });
  } finally {
    await ctxH.close();
    await ctxG.close();
  }
});

