const KEY = 'crickauction_last_room';
const TTL_MS = 2 * 60 * 60 * 1000;

export function saveLastRoom({ kind, code, title, path }) {
  if (!kind || !code || !path) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ kind, code, title: title || code, path, savedAt: Date.now() }));
  } catch { /* ignore storage errors */ }
}

export function readLastRoom(kind) {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const item = JSON.parse(raw);
    if (!item?.code || !item?.path || !item?.savedAt || Date.now() - item.savedAt > TTL_MS) {
      localStorage.removeItem(KEY);
      return null;
    }
    if (kind && item.kind !== kind) return null;
    return item;
  } catch {
    return null;
  }
}

export function clearLastRoom(code) {
  try {
    if (!code) {
      localStorage.removeItem(KEY);
      return;
    }
    const raw = localStorage.getItem(KEY);
    if (!raw) return;
    if (JSON.parse(raw)?.code === code) localStorage.removeItem(KEY);
  } catch { /* ignore storage errors */ }
}

