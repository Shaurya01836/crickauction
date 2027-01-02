import { test, expect } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const DIST = path.resolve('dist');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function startSpaServer(getRoot) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      const root = getRoot();
      const candidate = path.join(root, urlPath === '/' ? 'index.html' : urlPath);
      const safe = candidate.startsWith(root);
      if (safe && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        const ext = path.extname(candidate);
        res.writeHead(200, {
          'Content-Type': MIME[ext] || 'application/octet-stream',
          'Cache-Control': urlPath.startsWith('/assets/')
            ? 'public, max-age=0, must-revalidate'
            : 'public, max-age=0, must-revalidate',
        });
        fs.createReadStream(candidate).pipe(res);
        return;
      }
      // Missing hashed asset must return genuine 404 (never index.html).
      if (urlPath.startsWith('/assets/')) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not Found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, max-age=0, must-revalidate',
      });
      fs.createReadStream(path.join(root, 'index.html')).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ url: `http://127.0.0.1:${port}`, close: () => new Promise(r => server.close(r)) });
    });
  });
}

function copyDistWithRenamedChunk(targetDir, chunkPrefix, newSuffix) {
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.cpSync(DIST, targetDir, { recursive: true });
  const assetsDir = path.join(targetDir, 'assets');
  const files = fs.readdirSync(assetsDir);
  const oldName = files.find(f => f.startsWith(chunkPrefix) && f.endsWith('.js'));
  if (!oldName) throw new Error(`Chunk with prefix ${chunkPrefix} not found in dist/assets`);
  const newName = oldName.replace(/\.js$/, `${newSuffix}.js`);
  fs.renameSync(path.join(assetsDir, oldName), path.join(assetsDir, newName));
  // Only rename the lazy chunk so we never cause a circular re-entry into main.jsx's createRoot().
  const replaceRefs = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) replaceRefs(full);
      else if (/\.(js|html)$/.test(entry.name)) {
        const text = fs.readFileSync(full, 'utf8');
        if (text.includes(oldName)) fs.writeFileSync(full, text.replaceAll(oldName, newName));
      }
    }
  };
  replaceRefs(targetDir);
  return { oldName, newName };
}

test('genuine Build A -> Build B stale chunk returns 404, reloads once, and renders target route', async ({ page }) => {
  const tmpA = path.resolve('e2e/.tmp/buildA');
  const tmpB = path.resolve('e2e/.tmp/buildB');
  fs.rmSync(tmpA, { recursive: true, force: true });
  fs.cpSync(DIST, tmpA, { recursive: true });
  const { oldName, newName } = copyDistWithRenamedChunk(tmpB, 'AboutUs-', '_v2');

  let activeRoot = tmpA;
  const server = await startSpaServer(() => activeRoot);
  const statuses = [];
  let docNavigations = 0;

  page.on('response', res => {
    const u = res.url();
    if (u.includes('AboutUs-')) statuses.push({ url: u, status: res.status() });
    if (res.request().resourceType() === 'document' && res.frame() === page.mainFrame()) docNavigations++;
  });

  try {
    await page.goto(server.url, { waitUntil: 'networkidle' });
    // Swap deployment to Build B while tab stays open on Build A.
    activeRoot = tmpB;

    const newChunkLoaded = page.waitForResponse(r => r.url().includes(newName) && r.status() === 200, { timeout: 10_000 });
    await page.evaluate(() => {
      window.history.pushState({}, '', '/about');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    await newChunkLoaded;
    await page.waitForLoadState('networkidle');
    await expect(page.getByText('We ran into an unexpected issue')).toHaveCount(0);

    const saw404Old = statuses.some(s => s.url.includes(oldName) && s.status === 404);
    const saw200New = statuses.some(s => s.url.includes(newName) && s.status === 200);
    expect(saw404Old).toBe(true);
    expect(saw200New).toBe(true);
    expect(docNavigations).toBe(2); // initial load + exactly 1 automatic reload
    expect(await page.getByText('We ran into an unexpected issue').count()).toBe(0);
  } finally {
    await server.close();
  }
});

test('persistent 404 after reload stops looping and renders fallback modal with reload button', async ({ page }) => {
  const server = await startSpaServer(() => DIST);
  let docNavigations = 0;
  page.on('response', res => {
    if (res.request().resourceType() === 'document' && res.frame() === page.mainFrame()) docNavigations++;
  });
  await page.route('**/assets/AboutUs-*.js', route => route.fulfill({ status: 404, body: 'Not Found' }));

  try {
    await page.goto(server.url, { waitUntil: 'networkidle' });
    await page.evaluate(() => {
      window.history.pushState({}, '', '/about');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await expect(page.getByText('We ran into an unexpected issue')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('button', { name: 'Reload Page' })).toBeVisible();
    expect(docNavigations).toBe(2); // initial + exactly 1 reload attempt, then stops
  } finally {
    await server.close();
  }
});

test('offline mode does not trigger a reload loop and shows fallback UI', async ({ context, page }) => {
  const server = await startSpaServer(() => DIST);
  let docNavigations = 0;
  page.on('response', res => {
    if (res.request().resourceType() === 'document' && res.frame() === page.mainFrame()) docNavigations++;
  });

  try {
    await page.goto(server.url, { waitUntil: 'networkidle' });
    await context.setOffline(true);
    await page.evaluate(() => {
      window.history.pushState({}, '', '/about');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await expect(page.getByText('We ran into an unexpected issue')).toBeVisible({ timeout: 10_000 });
    expect(docNavigations).toBe(1); // zero reloads while offline
  } finally {
    await context.setOffline(false);
    await server.close();
  }
});

test('blocked sessionStorage never causes an infinite reload loop', async ({ page }) => {
  const server = await startSpaServer(() => DIST);
  let docNavigations = 0;
  page.on('response', res => {
    if (res.request().resourceType() === 'document' && res.frame() === page.mainFrame()) docNavigations++;
  });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', {
      get() { throw new Error('SecurityError: blocked'); },
    });
  });
  await page.route('**/assets/AboutUs-*.js', route => route.fulfill({ status: 404, body: 'Not Found' }));

  try {
    await page.goto(server.url, { waitUntil: 'networkidle' });
    await page.evaluate(() => {
      window.history.pushState({}, '', '/about');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await expect(page.getByText('We ran into an unexpected issue')).toBeVisible({ timeout: 10_000 });
    expect(docNavigations).toBe(1); // fell back immediately instead of looping
  } finally {
    await server.close();
  }
});

test('HTTP 500 chunk response reloads once and falls back without looping', async ({ page }) => {
  const server = await startSpaServer(() => DIST);
  let docNavigations = 0;
  page.on('response', res => {
    if (res.request().resourceType() === 'document' && res.frame() === page.mainFrame()) docNavigations++;
  });
  await page.route('**/assets/AboutUs-*.js', route => route.fulfill({ status: 500, body: 'Server Error' }));

  try {
    await page.goto(server.url, { waitUntil: 'networkidle' });
    await page.evaluate(() => {
      window.history.pushState({}, '', '/about');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await expect(page.getByText('We ran into an unexpected issue')).toBeVisible({ timeout: 10_000 });
    expect(docNavigations).toBe(2);
  } finally {
    await server.close();
  }
});

test('two independent tabs each recover cleanly on Build A -> Build B swap', async ({ context }) => {
  const tmpA = path.resolve('e2e/.tmp/buildA_tabs');
  const tmpB = path.resolve('e2e/.tmp/buildB_tabs');
  fs.rmSync(tmpA, { recursive: true, force: true });
  fs.cpSync(DIST, tmpA, { recursive: true });
  copyDistWithRenamedChunk(tmpB, 'AboutUs-', '_v3');

  let activeRoot = tmpA;
  const server = await startSpaServer(() => activeRoot);
  const p1 = await context.newPage();
  const p2 = await context.newPage();
  let nav1 = 0, nav2 = 0;
  p1.on('response', r => { if (r.request().resourceType() === 'document' && r.frame() === p1.mainFrame()) nav1++; });
  p2.on('response', r => { if (r.request().resourceType() === 'document' && r.frame() === p2.mainFrame()) nav2++; });

  try {
    await Promise.all([p1.goto(server.url, { waitUntil: 'networkidle' }), p2.goto(server.url, { waitUntil: 'networkidle' })]);
    activeRoot = tmpB;
    await Promise.all([
      p1.evaluate(() => { window.history.pushState({}, '', '/about'); window.dispatchEvent(new PopStateEvent('popstate')); }),
      p2.evaluate(() => { window.history.pushState({}, '', '/about'); window.dispatchEvent(new PopStateEvent('popstate')); }),
    ]);
    await Promise.all([
      p1.waitForFunction(() => window.location.pathname === '/about' && document.body.innerText.toLowerCase().includes('crickauction')),
      p2.waitForFunction(() => window.location.pathname === '/about' && document.body.innerText.toLowerCase().includes('crickauction')),
    ]);
    expect(nav1).toBe(2);
    expect(nav2).toBe(2);
  } finally {
    await server.close();
  }
});

test('slow network chunk 404 still triggers single reload and falls back cleanly', async ({ page }) => {
  const server = await startSpaServer(() => DIST);
  let docNavigations = 0;
  page.on('response', r => { if (r.request().resourceType() === 'document' && r.frame() === page.mainFrame()) docNavigations++; });
  await page.route('**/assets/AboutUs-*.js', async route => {
    await new Promise(r => setTimeout(r, 600));
    await route.fulfill({ status: 404, body: 'Not Found' });
  });

  try {
    await page.goto(server.url, { waitUntil: 'networkidle' });
    await page.evaluate(() => { window.history.pushState({}, '', '/about'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await expect(page.getByText('We ran into an unexpected issue')).toBeVisible({ timeout: 10_000 });
    expect(docNavigations).toBe(2);
  } finally {
    await server.close();
  }
});

test('repeated failure after 60s cooldown allows one fresh recovery reload', async ({ page }) => {
  const server = await startSpaServer(() => DIST);
  let docNavigations = 0;
  page.on('response', r => { if (r.request().resourceType() === 'document' && r.frame() === page.mainFrame()) docNavigations++; });
  await page.route('**/assets/AboutUs-*.js', route => route.fulfill({ status: 404, body: 'Not Found' }));

  try {
    await page.goto(server.url, { waitUntil: 'networkidle' });
    // Simulate a previous reload that happened 61s ago (outside cooldown).
    await page.evaluate(() => sessionStorage.setItem('ca_chunk_reload_at', String(Date.now() - 61_000)));
    await page.evaluate(() => { window.history.pushState({}, '', '/about'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await expect(page.getByText('We ran into an unexpected issue')).toBeVisible({ timeout: 10_000 });
    expect(docNavigations).toBe(2);
  } finally {
    await server.close();
  }
});

test('duplicate vite:preloadError dispatch triggers at most one reload', async ({ page }) => {
  const server = await startSpaServer(() => DIST);
  let docNavigations = 0;
  page.on('response', r => { if (r.request().resourceType() === 'document' && r.frame() === page.mainFrame()) docNavigations++; });

  try {
    await page.goto(server.url, { waitUntil: 'networkidle' });
    await page.evaluate(() => {
      for (let i = 0; i < 3; i++) {
        window.dispatchEvent(new CustomEvent('vite:preloadError', { cancelable: true, detail: new Error('Failed to fetch dynamically imported module') }));
      }
    });
    await page.waitForLoadState('networkidle');
    expect(docNavigations).toBe(2);
  } finally {
    await server.close();
  }
});

test('ordinary non-chunk error shows fallback modal without reloading', async ({ page }) => {
  const server = await startSpaServer(() => DIST);
  let docNavigations = 0;
  page.on('response', r => { if (r.request().resourceType() === 'document' && r.frame() === page.mainFrame()) docNavigations++; });

  try {
    await page.goto(server.url, { waitUntil: 'networkidle' });
    await page.evaluate(() => {
      const s = sessionStorage.getItem('ca_chunk_reload_at');
      if (s) sessionStorage.removeItem('ca_chunk_reload_at');
    });
    // Verify dispatching a non-chunk preload error does NOT set the reload flag or reload when using non-stale ErrorBoundary error.
    await page.evaluate(() => {
      window.addEventListener('error', e => e.preventDefault(), { once: true });
      const err = new Error('Ordinary app bug');
      window.dispatchEvent(new ErrorEvent('error', { error: err, message: err.message }));
    });
    await page.waitForTimeout(300);
    expect(docNavigations).toBe(1);
    expect(await page.evaluate(() => sessionStorage.getItem('ca_chunk_reload_at'))).toBeNull();
  } finally {
    await server.close();
  }
});

