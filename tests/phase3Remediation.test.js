import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoom, command, restoreRoomState } from '../cloudflare/room.js';
import { MAX_USERNAME_LENGTH, validateUsername, dedupeDisplayName } from '../src/lib/auctionRules.js';

test('AUD-007: username validation rejects empty/oversized names without silent truncation', () => {
  assert.equal(validateUsername('   ').ok, false);
  assert.equal(validateUsername('A'.repeat(MAX_USERNAME_LENGTH + 1)).ok, false);
  assert.deepEqual(validateUsername('  MS   Dhoni  '), { ok: true, value: 'MS Dhoni' });
  assert.deepEqual(validateUsername('Ravi @ 7!'), { ok: true, value: 'Ravi @ 7!' });

  const now = 1_700_000_000_000;
  assert.throws(
    () => createRoom('NMERR1', 'u0', { auctionType: 'sprint5', name: 'A'.repeat(MAX_USERNAME_LENGTH + 5), team: 'CSK' }, now),
    /32 characters or less/
  );
  assert.throws(
    () => createRoom('NMERR2', 'u0', { auctionType: 'sprint5', name: '   ', team: 'CSK' }, now),
    /Please enter a name/
  );
});

test('AUD-007: duplicate display names are disambiguated without changing uid/auth; legacy rooms preserved', () => {
  assert.equal(dedupeDisplayName('Aryan', ['Aryan', 'Aryan (2)']), 'Aryan (3)');
  const longBase = 'A'.repeat(MAX_USERNAME_LENGTH);
  const dedupedLong = dedupeDisplayName(longBase, [longBase]);
  assert.ok(dedupedLong.length <= MAX_USERNAME_LENGTH && dedupedLong.endsWith(' (2)'));

  const now = 1_700_000_000_000;
  const r = createRoom('NMDUP', 'u0', { auctionType: 'sprint5', name: 'SameName', team: 'CSK' }, now);
  command(r, 'u1', { type: 'join', name: 'samename', team: 'MI' }, now);
  command(r, 'u2', { type: 'join', name: 'SameName', team: 'RCB' }, now);

  assert.equal(r.players.find(p => p.id === 'u0').name, 'SameName');
  assert.equal(r.players.find(p => p.id === 'u1').name, 'samename (2)');
  assert.equal(r.players.find(p => p.id === 'u2').name, 'SameName (3)');

  // Legacy room with >32-char name continues restoring cleanly
  const legacy = {
    id: 'NMLEG', auctionType: 'sprint5', status: 'waiting',
    settings: { budget: 60, bidTimer: 10 },
    players: [{ id: 'u0', name: 'L'.repeat(80), isHost: true, isBot: false, isOnline: true }],
    roomTeams: [], bannedPlayers: [], messages: [],
  };
  const restored = restoreRoomState(legacy);
  assert.equal(restored.players[0].name.length, 80);
});

