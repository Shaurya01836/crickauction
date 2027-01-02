import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoom, command, alarmRoom, presence, nextDeadline, HOST_TRANSFER_GRACE_MS } from '../cloudflare/room.js';
import { checkUidRoomRateLimit, _resetUidRateLimitForTest } from '../cloudflare/roomRoute.js';

test('AUD-003: per-verified-UID rate limit blocks one abuser without blocking 100 distinct users on shared IP', () => {
  _resetUidRateLimitForTest();
  const now = 1_700_000_000_000;

  // One noisy user hits limit at request 31
  for (let i = 0; i < 30; i++) {
    assert.equal(checkUidRoomRateLimit('abuser-uid', now + i).allowed, true);
  }
  const blocked = checkUidRoomRateLimit('abuser-uid', now + 31);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfter >= 1);

  // 100 distinct authenticated users on the same shared IP all succeed
  for (let i = 0; i < 100; i++) {
    assert.equal(checkUidRoomRateLimit(`shared-ip-user-${i}`, now + 50).allowed, true);
  }
});

test('AUD-004: waiting-room host transfer uses 10s grace window and rejects stale deadlines', () => {
  let now = 1_700_000_000_000;
  const r = createRoom('GRC1', 'u0', { auctionType: 'sprint5', name: 'Host', team: 'CSK' }, now);
  presence(r, 'u0', true, now);
  command(r, 'u1', { type: 'join', name: 'Guest', team: 'MI' }, now);
  presence(r, 'u1', true, now);

  // Disconnect host -> grace period scheduled, host NOT transferred yet
  presence(r, 'u0', false, now);
  assert.equal(r.hostId, 'u0');
  assert.equal(r.hostTransferAt, now + HOST_TRANSFER_GRACE_MS);
  assert.equal(nextDeadline(r), now + HOST_TRANSFER_GRACE_MS);

  // Alarm before deadline does nothing
  assert.equal(alarmRoom(r, now + HOST_TRANSFER_GRACE_MS - 1), undefined);
  assert.equal(r.hostId, 'u0');

  // Reconnect BEFORE grace expires -> clears deadline, preserves host
  presence(r, 'u0', true, now + 4000);
  assert.equal(r.hostTransferAt, null);
  assert.equal(r.hostId, 'u0');
  assert.equal(alarmRoom(r, now + HOST_TRANSFER_GRACE_MS + 100), undefined);
  assert.equal(r.hostId, 'u0');

  // Disconnect again and stay offline PAST grace -> transfers host on alarm
  const t2 = now + 20_000;
  presence(r, 'u0', false, t2);
  assert.equal(alarmRoom(r, t2 + HOST_TRANSFER_GRACE_MS), 'PRESENCE_UPDATE');
  assert.equal(r.hostId, 'u1');
  assert.equal(r.hostTransferAt, null);

  // Stale grace deadline cleared on auction start
  const r2 = createRoom('GRC2', 'u0', { auctionType: 'sprint5', name: 'Host', team: 'CSK' }, now);
  presence(r2, 'u0', true, now);
  command(r2, 'u1', { type: 'join', name: 'Guest', team: 'MI' }, now);
  presence(r2, 'u1', true, now);
  presence(r2, 'u0', false, now);
  assert.ok(r2.hostTransferAt != null);
  command(r2, 'u0', { type: 'start' }, now + 1000);
  assert.equal(r2.hostTransferAt, null);
  assert.equal(alarmRoom(r2, now + HOST_TRANSFER_GRACE_MS + 5000), undefined);
  assert.equal(r2.hostId, 'u0');
});

test('AUD-005: only host can skip SOLD/UNSOLD reveal; duplicates cannot double-advance; bidding pass unchanged', () => {
  let now = 1_700_000_000_000;
  const r = createRoom('SKP1', 'u0', { auctionType: 'sprint5', name: 'Host', team: 'CSK' }, now);
  presence(r, 'u0', true, now);
  command(r, 'u1', { type: 'join', name: 'Guest', team: 'MI' }, now);
  presence(r, 'u1', true, now);
  command(r, 'u0', { type: 'start' }, now);

  const pid = r.currentAuction.playerId;
  // Normal bidding pass works for non-host
  command(r, 'u1', { type: 'bid', expectedPlayerId: pid }, now);
  assert.equal(command(r, 'u1', { type: 'pass', expectedPlayerId: pid, expectedStatus: 'bidding' }, now), 'PASS_UPDATE');
  assert.equal(command(r, 'u0', { type: 'pass', expectedPlayerId: pid, expectedStatus: 'bidding' }, now), 'LOT_SOLD');
  assert.equal(r.currentAuction.status, 'sold');

  // Non-host CANNOT skip SOLD reveal
  assert.throws(
    () => command(r, 'u1', { type: 'pass', expectedPlayerId: pid, expectedStatus: 'sold' }, now + 100),
    /Only the host can skip the reveal/
  );
  assert.equal(r.currentAuction.playerId, pid);

  // Host CAN skip reveal once
  assert.equal(command(r, 'u0', { type: 'pass', expectedPlayerId: pid, expectedStatus: 'sold' }, now + 200), 'NEXT_LOT');
  const nextPid = r.currentAuction.playerId;
  assert.notEqual(nextPid, pid);

  // Duplicate/delayed skip for previous lot is rejected (cannot advance multiple players)
  assert.throws(
    () => command(r, 'u0', { type: 'pass', expectedPlayerId: pid, expectedStatus: 'sold' }, now + 250),
    /Lot has changed/
  );
  assert.equal(r.currentAuction.playerId, nextPid);
});

