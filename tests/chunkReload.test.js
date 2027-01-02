import test from 'node:test';
import assert from 'node:assert/strict';
import { isStaleChunkError, tryReloadForStaleChunk, _resetChunkReloadForTest } from '../src/lib/chunkReload.js';

function memStorage() {
  const map = new Map();
  return {
    getItem: k => map.has(k) ? map.get(k) : null,
    setItem: (k, v) => { map.set(k, String(v)); },
  };
}

test('stale chunk reload guard shares state, prevents loops, handles offline and blocked storage', () => {
  assert.equal(isStaleChunkError(new Error('Failed to fetch dynamically imported module: /assets/Foo.js')), true);
  assert.equal(isStaleChunkError(new Error('ChunkLoadError: Loading chunk 12 failed')), true);
  assert.equal(isStaleChunkError(new Error('Cannot read properties of undefined')), false);

  // Offline: never reload.
  _resetChunkReloadForTest();
  let reloads = 0;
  assert.equal(tryReloadForStaleChunk(new Error('Failed to fetch dynamically imported module'), {
    storage: memStorage(), nav: { onLine: false }, reload: () => { reloads++; }, now: 1000,
  }), false);
  assert.equal(reloads, 0);

  // Blocked sessionStorage: never reload (no infinite loop).
  _resetChunkReloadForTest();
  const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  assert.equal(tryReloadForStaleChunk(new Error('ChunkLoadError'), {
    storage: broken, nav: { onLine: true }, reload: () => { reloads++; }, now: 1000,
  }), false);
  assert.equal(reloads, 0);

  // First stale error reloads once; duplicate call (ErrorBoundary after vite:preloadError) does not.
  _resetChunkReloadForTest();
  const store = memStorage();
  assert.equal(tryReloadForStaleChunk(null, { force: true, storage: store, nav: { onLine: true }, reload: () => { reloads++; }, now: 10000 }), true);
  assert.equal(tryReloadForStaleChunk(new Error('Failed to fetch dynamically imported module'), { storage: store, nav: { onLine: true }, reload: () => { reloads++; }, now: 10100 }), false);
  assert.equal(reloads, 1);

  // Persistent failure after simulated fresh page load within 60s cooldown falls back to ErrorBoundary.
  _resetChunkReloadForTest();
  assert.equal(tryReloadForStaleChunk(new Error('Failed to fetch dynamically imported module'), { storage: store, nav: { onLine: true }, reload: () => { reloads++; }, now: 25000 }), false);
  assert.equal(reloads, 1);

  // After cooldown (>60s), a later deploy can recover again.
  _resetChunkReloadForTest();
  assert.equal(tryReloadForStaleChunk(new Error('Failed to fetch dynamically imported module'), { storage: store, nav: { onLine: true }, reload: () => { reloads++; }, now: 75000 }), true);
  assert.equal(reloads, 2);

  // Backward device clock jump (now < last) must not block recovery.
  _resetChunkReloadForTest();
  assert.equal(tryReloadForStaleChunk(new Error('Failed to fetch dynamically imported module'), { storage: store, nav: { onLine: true }, reload: () => { reloads++; }, now: 50000 }), true);
  assert.equal(reloads, 3);
});

