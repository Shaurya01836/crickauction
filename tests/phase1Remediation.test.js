import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoom, command, presence } from '../cloudflare/room.js';
import { MAX_CHAT_LENGTH, trimMessages, classifyBidOutcome } from '../src/lib/auctionRules.js';
import { AuctionRoomDO } from '../cloudflare/AuctionRoomDO.js';

test('AUD-001: chat length cap, separate system log retention, and bounded trim', () => {
  let now = 1_700_000_000_000;
  const r = createRoom('CHFIX', 'u0', { auctionType: 'sprint5', name: 'Host', team: 'CSK' }, now);
  presence(r, 'u0', true, now);
  command(r, 'u1', { type: 'join', name: 'Guest', team: 'MI' }, now);
  presence(r, 'u1', true, now);
  command(r, 'u0', { type: 'start' }, now);
  const pid = r.currentAuction.playerId;
  command(r, 'u1', { type: 'bid', expectedPlayerId: pid }, now);
  command(r, 'u0', { type: 'pass', expectedPlayerId: pid, expectedStatus: 'bidding' }, now);
  command(r, 'u1', { type: 'pass', expectedPlayerId: pid, expectedStatus: 'bidding' }, now);

  const soldBefore = r.messages.filter(m => m.type === 'sold_card').length;
  assert.equal(soldBefore, 1);

  // 501-char text rejected; 500-char text accepted.
  assert.throws(() => command(r, 'u1', { type: 'chat', kind: 'text', text: 'x'.repeat(MAX_CHAT_LENGTH + 1) }, now + 1), /500 characters/);
  for (let i = 0; i < 60; i++) {
    command(r, 'u1', { type: 'chat', kind: 'text', text: 'x'.repeat(MAX_CHAT_LENGTH) }, now + 10 + i);
  }
  const soldAfter = r.messages.filter(m => m.type === 'sold_card').length;
  const chatAfter = r.messages.filter(m => m.type === 'text').length;
  assert.equal(soldAfter, 1, 'chat spam must not evict sold_card logs');
  assert.equal(chatAfter, 50, 'user chat must stay capped at 50');

  // System logs are also independently capped at 50.
  const many = Array.from({ length: 80 }, (_, i) => ({ id: `s${i}`, timestamp: i, type: 'log', text: 'ok' }));
  assert.equal(trimMessages(many).length, 50);

  // Worst-case 50x500 chat + system logs stays far below previous 206.2 KB.
  const bytes = JSON.stringify(r.messages).length;
  assert.ok(bytes < 40_000, `expected bounded messages <40KB, got ${bytes}`);
});

test('AUD-001: AuctionRoomDO rate-limits chat per uid across multiple sockets with zero extra writes', async () => {
  const room = createRoom('CHDO', 'u0', { auctionType: 'sprint5', name: 'Host', team: 'CSK' }, Date.now());
  presence(room, 'u0', true, Date.now());
  command(room, 'u1', { type: 'join', name: 'Guest', team: 'MI' }, Date.now());
  presence(room, 'u1', true, Date.now());

  let saves = 0;
  const fakeDO = Object.create(AuctionRoomDO.prototype);
  fakeDO.ctx = { getWebSockets: () => [] };
  fakeDO.read = () => room;
  fakeDO.save = async () => { saves++; };

  const mkWs = uid => {
    const sent = [];
    return {
      sent,
      readyState: 1,
      deserializeAttachment: () => ({ uid }),
      send: msg => sent.push(JSON.parse(msg)),
      close: () => {},
    };
  };

  const tab1 = mkWs('u1');
  const tab2 = mkWs('u1'); // Same user, second tab!

  await fakeDO.webSocketMessage(tab1, JSON.stringify({ requestId: '1', type: 'chat', kind: 'text', text: 'hello' }));
  assert.equal(tab1.sent[0].error, undefined);
  assert.equal(saves, 1);

  // Immediate second message from a DIFFERENT tab of the same user is rejected without calling save().
  await fakeDO.webSocketMessage(tab2, JSON.stringify({ requestId: '2', type: 'chat', kind: 'text', text: 'spam' }));
  assert.match(tab2.sent[0].error, /Slow down/);
  assert.equal(saves, 1);
});

test('AUD-002: classifyBidOutcome distinguishes ACK, accepted, outbid, state_changed, and network failure', () => {
  // 1. Bare multiplayer ACK -> accepted
  assert.deepEqual(
    classifyBidOutcome({ result: undefined, playerId: 'p1', bidToPlace: 2, userId: 'u1', isSolo: false }),
    { status: 'accepted', isAccepted: true, feedback: null }
  );

  // 2. Snapshot where we hold the winning bid -> accepted
  assert.deepEqual(
    classifyBidOutcome({ result: { currentAuction: { playerId: 'p1', highBidderId: 'u1', currentBid: 2 } }, playerId: 'p1', bidToPlace: 2, userId: 'u1', isSolo: false }),
    { status: 'accepted', isAccepted: true, feedback: null }
  );

  // 3. Superseded snapshot where someone else is >= bidToPlace -> outbid (not silently ignored!)
  const outbid = classifyBidOutcome({ result: { currentAuction: { playerId: 'p1', highBidderId: 'u2', currentBid: 2.2 } }, playerId: 'p1', bidToPlace: 2, userId: 'u1', isSolo: false });
  assert.equal(outbid.status, 'outbid');
  assert.equal(outbid.isAccepted, false);
  assert.match(outbid.feedback, /Outbid/);

  // 4. Lot changed
  const changed = classifyBidOutcome({ result: { currentAuction: { playerId: 'p2', highBidderId: 'u2', currentBid: 1 } }, playerId: 'p1', bidToPlace: 2, userId: 'u1', isSolo: false });
  assert.equal(changed.status, 'state_changed');

  // 5. Rejected errors
  assert.equal(classifyBidOutcome({ error: new Error('Bidding is closed.') }).status, 'state_changed');
  assert.equal(classifyBidOutcome({ error: new Error('Disconnected. Check the latest room state.') }).status, 'network_unknown');
  assert.equal(classifyBidOutcome({ error: new Error('Bid unconfirmed. Check the current price before bidding again.') }).status, 'network_unknown');
});

