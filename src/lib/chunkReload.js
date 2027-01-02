const STALE_CHUNK_RE = /Failed to fetch dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk \d+ failed/i;
const STORAGE_KEY = 'ca_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 60_000;

let reloadTriggered = false;

export function isStaleChunkError(error) {
  return STALE_CHUNK_RE.test(String(error?.message || error || ''));
}

export function tryReloadForStaleChunk(error, {
  force = false,
  storage,
  nav = typeof navigator !== 'undefined' ? navigator : null,
  reload = () => window.location.reload(),
  now = Date.now(),
} = {}) {
  if (reloadTriggered) return false;
  if (!force && !isStaleChunkError(error)) return false;
  if (nav && nav.onLine === false) return false;
  try {
    const store = storage !== undefined ? storage : (typeof sessionStorage !== 'undefined' ? sessionStorage : null);
    if (!store) return false;
    const last = Number(store.getItem(STORAGE_KEY) || 0);
    if (last && now >= last && now - last <= RELOAD_COOLDOWN_MS) return false;
    store.setItem(STORAGE_KEY, String(now));
    reloadTriggered = true;
    reload();
    return true;
  } catch {
    // Blocked storage must fall back to the error screen rather than looping reloads.
    return false;
  }
}

export function _resetChunkReloadForTest() {
  reloadTriggered = false;
}

