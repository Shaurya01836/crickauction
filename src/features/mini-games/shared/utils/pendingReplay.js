import { readStorageJson, writeStorageJson } from './storage.js';

export const PENDING_REPLAY_SCHEMA_VERSION = 1;
const inflightReplays = new Map();

export function pendingReplayKey(uid, gameId) {
  return `league-pending:${uid}:${gameId}`;
}

function isValidPendingRecord(data) {
  return Boolean(
    data && typeof data === 'object' &&
    typeof data.sessionId === 'string' && data.sessionId &&
    Array.isArray(data.answers) && data.answers.length > 0 &&
    Number.isSafeInteger(data.streak) && data.streak > 0 &&
    Number.isFinite(data.expiresAt)
  );
}

export function readPendingReplay(uid, gameId) {
  if (!uid || !gameId) return null;
  const data = readStorageJson(pendingReplayKey(uid, gameId), null);
  if (!isValidPendingRecord(data)) return null;
  return {
    v: PENDING_REPLAY_SCHEMA_VERSION,
    sessionId: data.sessionId,
    answers: data.answers,
    streak: data.streak,
    expiresAt: data.expiresAt,
  };
}

export function writePendingReplay(uid, gameId, record) {
  if (!uid || !gameId || !isValidPendingRecord(record)) return false;
  return writeStorageJson(pendingReplayKey(uid, gameId), {
    sessionId: record.sessionId,
    answers: record.answers,
    streak: record.streak,
    expiresAt: record.expiresAt,
  });
}

export function clearPendingReplay(uid, gameId, sessionId) {
  if (!uid || !gameId || !sessionId) return false;
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    const existing = readPendingReplay(uid, gameId);
    if (!existing || existing.sessionId !== sessionId) return false;
    window.localStorage.removeItem(pendingReplayKey(uid, gameId));
    return true;
  } catch {
    return false;
  }
}

export function classifyReplayError(err) {
  const status = err?.status;
  const msg = String(err?.message || '');
  if (status === 409 && /expired or already submitted/i.test(msg)) return { terminal: true, status: 'conflict' };
  if (status === 409 && /session expired\./i.test(msg)) return { terminal: true, status: 'expired' };
  if (status === 409 && /already submitted/i.test(msg)) return { terminal: true, status: 'conflict' };
  if (status === 400) return { terminal: true, status: 'invalid' };
  return { terminal: false, status: 'pending' };
}

export function submitPendingReplay({
  uid,
  gameId,
  record = readPendingReplay(uid, gameId),
  requestFn,
  keepalive = false,
  now = Date.now(),
}) {
  if (!uid || !gameId || !record) return Promise.resolve({ ok: true, status: 'idle', cleared: false });
  if (now > record.expiresAt) {
    clearPendingReplay(uid, gameId, record.sessionId);
    return Promise.resolve({ ok: false, status: 'expired', cleared: true });
  }
  const key = `${uid}:${gameId}:${record.sessionId}`;
  const active = inflightReplays.get(key);
  if (active) return active;

  const flight = Promise.resolve()
    .then(() => requestFn(
      'play?game=' + gameId,
      { action: 'replay', sessionId: record.sessionId, answers: record.answers },
      undefined,
      keepalive ? { keepalive: true } : undefined,
    ))
    .then((res) => {
      clearPendingReplay(uid, gameId, record.sessionId);
      return {
        ok: true,
        status: 'saved',
        cleared: true,
        best: res.best,
        verifiedStreak: res.verifiedStreak,
        saved: Boolean(res.saved),
      };
    })
    .catch((err) => {
      const classified = classifyReplayError(err);
      if (classified.terminal) {
        clearPendingReplay(uid, gameId, record.sessionId);
      }
      return {
        ok: false,
        status: classified.status,
        cleared: classified.terminal,
        error: err,
      };
    })
    .finally(() => {
      inflightReplays.delete(key);
    });

  inflightReplays.set(key, flight);
  return flight;
}

