import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveLastRoom, readLastRoom, clearLastRoom } from '../src/lib/lastRoom.js';

function mockStorage() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: k => store.has(k) ? store.get(k) : null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k),
  };
  return store;
}

test('saveLastRoom / readLastRoom filters by kind and respects TTL', () => {
  const store = mockStorage();
  saveLastRoom({ kind: 'battle', code: 'ABC1234567', title: 'Blind Ranking', path: '/mini-games/blind-ranking?battle=ABC1234567' });

  assert.equal(readLastRoom('auction'), null);
  assert.equal(readLastRoom('battle')?.code, 'ABC1234567');
  assert.equal(readLastRoom()?.title, 'Blind Ranking');

  // Expired entry clears itself.
  const entry = JSON.parse(store.get('crickauction_last_room'));
  entry.savedAt = Date.now() - (3 * 60 * 60 * 1000);
  store.set('crickauction_last_room', JSON.stringify(entry));
  assert.equal(readLastRoom('battle'), null);
  assert.equal(store.size, 0);
});

test('clearLastRoom only removes matching code', () => {
  mockStorage();
  saveLastRoom({ kind: 'auction', code: 'ROOM1', title: 'Room ROOM1', path: '/lobby/ROOM1' });

  clearLastRoom('OTHER');
  assert.equal(readLastRoom('auction')?.code, 'ROOM1');

  clearLastRoom('ROOM1');
  assert.equal(readLastRoom('auction'), null);
});

