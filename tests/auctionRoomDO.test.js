import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { convertLegacyRoom } from '../cloudflare/importLegacyRooms.mjs';
import { DatabaseSync } from 'node:sqlite';
import { AuctionRoomDO } from '../cloudflare/AuctionRoomDO.js';
import { lobbyRetentions } from '../src/data/retentions.js';
import { getPlayerByOrderIndex } from '../src/lib/auctionRules.js';
import { isOverseasPlayer } from '../src/lib/auctionDisplay.js';
import { auctionReactions, reactionCooldownMs } from '../src/lib/auctionReactions.js';

function fixture() {
  const sqlite = new DatabaseSync(':memory:');
  const sockets = [];
  const directoryStatements = [];
  const ctx = {
    waitUntil(promise) { ctx.background = promise; },
    acceptWebSocket(ws) { sockets.push(ws); },
    getWebSockets: uid => sockets.filter(s => !uid || s.uid === uid),
    storage: { sql: { exec: (sql,...args) => sqlite.prepare(sql).all(...args) },
      transactionSync(fn) { sqlite.exec('BEGIN'); try { fn(); sqlite.exec('COMMIT'); } catch (e) { sqlite.exec('ROLLBACK'); throw e; } },
      getAlarm() { return ctx.deadline ?? null; },
      setAlarm(at) { ctx.deadline = at; }, deleteAlarm() { ctx.deadline = null; } },
  };
  const directory = new DatabaseSync(':memory:');
  directory.exec(readFileSync(new URL('../cloudflare/schema.sql', import.meta.url), 'utf8'));
  const env = { DB: {
    prepare(sql) {
      directoryStatements.push(sql);
      const stmt = directory.prepare(sql);
      return { all: () => stmt.all(), bind: (...args) => ({ all: () => stmt.all(...args) }) };
    },
    batch: async statements => statements.map(stmt => ({results:stmt.all()})),
  } };
  let room = new AuctionRoomDO(ctx, env);
  const stateWrites = () => sqlite.prepare('SELECT total_changes() AS n').get().n;
  function socket(uid) {
    const ws = { uid, readyState: 1, events: [], deserializeAttachment: () => ({uid}),
      send(s) { this.events.push(JSON.parse(s)); }, close(code) { this.readyState = 3; this.code = code; } };
    sockets.push(ws);
    return ws;
  }
  async function http(uid, action) {
    return room.fetch(new Request('https://room/api/room/ABC123', {method:'POST',headers:{'X-Room-User':uid},body:JSON.stringify(action)}));
  }
  async function send(ws, action) {
    const requestId = crypto.randomUUID();
    await room.webSocketMessage(ws, JSON.stringify({...action,requestId}));
    return ws.events.find(e => e.requestId === requestId)?.error;
  }
  return {ctx, directory, directoryStatements, socket, http, send, stateWrites, read: () => room.read(), get room() {return room;}, restore() {room = new AuctionRoomDO(ctx,env);} };
}
test('Mini lobby keeps the saved CSK squad through a switch, restart and manager handoff', async () => {
  const f = fixture();
  assert.equal((await f.http('host', {type:'create', team:'MI', auctionType:'mini'})).status, 200);
  const host = f.socket('host');
  assert.equal(lobbyRetentions(f.read(), 'CSK').remainingPurse, 34.05);
  const settings = { ...f.read().settings };
  delete settings.miniRetentions;
  f.room.put('settings', settings);
  f.restore();
  assert.equal(lobbyRetentions(f.read(), 'CSK').remainingPurse, 28.05);
  assert.equal(await f.send(host, {type:'team', team:'CSK'}), undefined);
  const original = f.read().roomTeams[0];
  assert.equal(original.squad.length, 19);
  assert.equal(original.squad[5].id, 'p_279');
  assert.equal(original.budgetRemaining, 28.05);
  // A saved assignment must win over both versions of the default roster.
  const custom = { ...original, squad: original.squad.slice(1), budgetRemaining: 46.05, spent: 81.95 };
  f.room.put('roomTeams', [custom]);
  const preview = {players: custom.squad, remainingPurse: 46.05, totalSpent: 81.95};
  assert.deepEqual(lobbyRetentions(f.read(), 'CSK'), preview);
  assert.equal(await f.send(host, {type:'team', team:'MI'}), undefined);
  f.restore();
  assert.deepEqual(lobbyRetentions(f.read(), 'CSK'), preview);
  assert.equal(await f.send(host, {type:'team', team:'CSK'}), undefined);
  assert.deepEqual(f.read().roomTeams[0], custom);
  assert.equal(await f.send(host, {type:'team', team:'MI'}), undefined);
  assert.equal((await f.http('guest',{type:'join',team:'CSK'})).status, 200);
  f.restore();
  assert.equal(f.read().roomTeams.find(t => t.teamId === 'CSK').userId, 'guest');
  assert.deepEqual(lobbyRetentions(f.read(), 'CSK'), preview);
  assert.equal(f.read().vacantTeams.CSK, undefined);
});

async function lobby(isPublic = false) {
  const f = fixture();
  assert.equal((await f.http('host',{type:'create',name:'Host',team:'MI',auctionType:'mega',isPublic})).status,200);
  f.host = f.socket('host');
  await f.http('host',{type:'join'});
  f.guest = f.socket('guest');
  assert.equal((await f.http('guest',{type:'join',name:'Guest',team:'CSK'})).status,200);
  return f;
}
test('arena reactions broadcast once without writing room state or touching the alarm', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 10000 });
  const f = await lobby();
  const reaction = { type: 'reaction', emoji: Object.keys(auctionReactions)[0] };
  assert.match(await f.send(f.host, reaction), /Only active/);
  await f.send(f.host, { type: 'start' });
  f.restore();
  const spectator = f.socket('spectator');
  const writes = f.stateWrites();
  const deadline = f.ctx.deadline;
  assert.match(await f.send(spectator, reaction), /Only active/);
  assert.match(await f.send(f.host, { ...reaction, emoji: 'toString' }), /Invalid reaction/);
  assert.equal(await f.send(f.host, reaction), undefined);
  assert.match(await f.send(f.host, reaction), /Wait before/);
  for (const ws of [f.host, f.guest, spectator]) {
    assert.deepEqual(ws.events.filter(e => e.type === 'ROOM_REACTION'), [{ type: 'ROOM_REACTION', emoji: reaction.emoji }]);
  }
  t.mock.timers.tick(reactionCooldownMs);
  assert.equal(await f.send(f.host, reaction), undefined);
  assert.equal(f.stateWrites(), writes);
  assert.equal(f.ctx.deadline, deadline);
});

test('AI generation is restricted to the completed room host and locks survive a restart', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 10000 });
  const f = await lobby();
  const acquire = (uid, leaseId) => f.http(uid, { type: 'acquire-ai', leaseId });
  const release = leaseId => f.http('host', { type: 'release-ai', leaseId });
  assert.equal((await acquire('host', 'first')).status, 403);
  f.room.put('status', 'completed');
  assert.equal((await acquire('guest', 'first')).status, 403);
  const contenders = await Promise.all([acquire('host', 'first'), acquire('host', 'second')]);
  assert.deepEqual(contenders.map(response => response.status), [200, 409]);
  f.restore();
  assert.equal((await acquire('host', 'second')).status, 409);
  t.mock.timers.tick(120001);
  assert.equal((await acquire('host', 'second')).status, 200);
  await release('first');
  assert.equal((await acquire('host', 'third')).status, 409);
  await release('second');
  assert.equal((await acquire('host', 'third')).status, 200);
});

test('room serializes competing bids, rejects stale clicks, settles a purse and advances once across restart and alarm retry', async t => {
  t.mock.timers.enable({apis:['Date'],now:10000});
  const f = await lobby();
  assert.equal(await f.send(f.host,{type:'start'}),undefined);
  const id = f.read().currentAuction.playerId;
  const a = { type:'bid',expectedPlayerId:id,amount:10 };
  const results = await Promise.all([f.send(f.host,a),f.send(f.guest,a)]);
  assert.equal(results.filter(Boolean).length,1);
  assert.ok(await f.send(f.guest,{...a,amount:999}));
  assert.ok(await f.send(f.guest,{...a,amount:12,expectedPlayerId:'old'}));
  assert.equal(await f.send(f.guest,{...a,amount:12}),undefined);
  f.restore();
  assert.equal(f.read().currentAuction.currentBid,12);
  t.mock.timers.tick(10000);
  assert.ok(await f.send(f.host,{...a,amount:13}));
  await f.room.alarm();
  await f.room.alarm();
  const sold = f.read();
  assert.equal(sold.roomTeams.find(t => t.userId === 'guest').budgetRemaining,108);
  assert.equal(sold.messages.filter(m => m.type === 'sold_card').length,1);
  t.mock.timers.tick(5000);
  await f.room.alarm();
  await f.room.alarm();
  assert.equal(f.read().currentIndex,1);
  assert.notEqual(f.read().currentAuction.playerId,id);
});
test('warm bids and resyncs use the committed snapshot, then reload once after restart', async t => {
  const f = await lobby();
  await f.send(f.host, {type:'start'});
  const sql = t.mock.method(f.ctx.storage.sql, 'exec');
  const reads = () => sql.mock.calls.filter(call => call.arguments[0].startsWith('SELECT key,value FROM state')).length;
  const id = f.read().currentAuction.playerId;
  assert.equal(await f.send(f.host, {type:'bid', expectedPlayerId:id, amount:10}), undefined);
  await f.send(f.guest, {type:'resync'});
  assert.equal(f.guest.events.at(-1).room.currentAuction.currentBid, 10);
  assert.equal(reads(), 0);
  f.restore();
  await f.send(f.guest, {type:'resync'});
  assert.equal(f.guest.events.at(-1).room.currentAuction.currentBid, 10);
  assert.equal(reads(), 1);
});

test('active-room writes preserve chat, repeat joins, bid extensions and settlement', async t => {
  t.mock.timers.enable({apis:['Date'], now:10000});
  const f = await lobby();
  await f.send(f.host, {type:'start'});
  await f.room.alarm(); // Flush the directory so only the live lot needs an alarm.
  const alarm = t.mock.method(f.ctx.storage, 'setAlarm');
  let lastWrites = f.stateWrites();
  function checkWrites(state, sets) {
    assert.deepEqual([f.stateWrites() - lastWrites, alarm.mock.callCount()], [state, sets]);
    lastWrites = f.stateWrites();
    alarm.mock.resetCalls();
  }
  const originalDeadline = f.ctx.deadline;
  for (let i = 0; i < 10; i++) {
    t.mock.timers.tick(1000);
    assert.equal(await f.send(f.host, {type:'chat', kind:'text', text:'message ' + i}), undefined);
  }
  assert.equal(f.guest.events.at(-1).message.text, 'message 9');
  assert.equal(f.ctx.deadline, originalDeadline);
  checkWrites(10, 0);
  const events = f.guest.events.length;
  for (let i = 0; i < 3; i++) assert.equal((await f.http('guest', {type:'join', team:'CSK'})).status, 200);
  assert.equal(f.guest.events.length, events);
  checkWrites(0, 0);
  const id = f.read().currentAuction.playerId;
  assert.equal(await f.send(f.host, {type:'bid', expectedPlayerId:id, amount:10}), undefined);
  assert.ok(f.read().currentAuction.timerEndsAt > originalDeadline);
  // Earlier-alarm retention keeps the armed alarm until it fires and reschedules.
  assert.equal(f.ctx.deadline, originalDeadline);
  checkWrites(1, 0);
  const authDeadline = f.read().currentAuction.timerEndsAt;
  t.mock.timers.tick(f.ctx.deadline - Date.now());
  await f.room.alarm();
  assert.equal(f.read().currentAuction.status, 'bidding');
  assert.equal(f.ctx.deadline, authDeadline);
  t.mock.timers.tick(authDeadline - Date.now());
  await f.room.alarm();
  assert.equal(f.read().currentAuction.status, 'sold');
  assert.equal(f.ctx.deadline, Date.now() + 5000);
  checkWrites(4, 2);
});

test('chat and a repeat join during directory sync preserve broadcasts and the bid deadline', async t => {
  t.mock.timers.enable({apis:['Date'], now:10000});
  const f = await lobby();
  await f.send(f.host, {type:'start'});
  const firstSync = f.ctx.deadline;
  const auctionDeadline = f.read().currentAuction.timerEndsAt;
  const alarm = t.mock.method(f.ctx.storage, 'setAlarm');
  const writes = f.stateWrites();
  const senders = [f.host, f.guest];
  for (let i = 0; i < senders.length; i++) {
    t.mock.timers.tick(5);
    assert.equal(await f.send(senders[i], {type:'chat', kind:'text', text:'pending ' + i}), undefined);
    assert.equal(f.guest.events.filter(e => e.message).at(-1).message.text, 'pending ' + i);
  }
  t.mock.timers.tick(5);
  assert.equal((await f.http('guest', {type:'join'})).status, 200);
  assert.deepEqual([f.stateWrites() - writes, alarm.mock.callCount()], [2, 0]);
  assert.equal(f.ctx.deadline, firstSync);
  t.mock.timers.tick(firstSync - Date.now());
  await f.room.alarm();
  assert.equal(f.read().dirty, null);
  assert.equal(f.ctx.deadline, auctionDeadline);
});

test('squad and overseas ceilings apply to authoritative stored teams',async () => {
  const f = await lobby();
  await f.send(f.host,{type:'start'});
  const r = f.read();
  const index = r.playerOrder.findIndex(n => isOverseasPlayer(getPlayerByOrderIndex(n,'mega')));
  const player = getPlayerByOrderIndex(r.playerOrder[index],'mega');
  f.room.put('currentIndex',index);
  f.room.put('currentAuction',{...r.currentAuction,playerId:player.id});
  const action = {type:'bid',expectedPlayerId:player.id};
  f.room.put('overseasLimit',0);
  assert.match(await f.send(f.guest,action),/overseas/i);
  f.room.put('squadLimit',0);
  assert.match(await f.send(f.guest,action),/squad/i);
});

test('new public lobbies keep seats open and reject manual bot additions', async t => {
  t.mock.timers.enable({apis:['Date'], now:10000});
  const f = await lobby(true);
  f.socket('third');
  await f.http('third', {type:'join', team:'RR'});
  assert.equal(f.read().botAt, null);
  f.restore();
  t.mock.timers.tick(60000);
  await f.room.alarm();
  assert.equal(f.ctx.deadline, null);
  assert.equal(f.read().players.filter(p => p.isBot).length, 0);
  assert.match(await f.send(f.host, {type:'addBot', team:'GT'}), /private rooms/);
  assert.match(await f.send(f.host, {type:'fill'}), /private rooms/);
  assert.equal(f.read().players.filter(p => p.isBot).length, 0);
  assert.equal(await f.send(f.host, {type:'start'}), undefined);
  assert.equal(f.read().botAt, null);
});

test('private cloud hosts can add one bot or fill all remaining seats', async () => {
  const f = await lobby(false);
  assert.equal(await f.send(f.host, {type:'addBot', team:'GT'}), undefined);
  assert.equal(await f.send(f.host, {type:'fill'}), undefined);
  assert.equal(f.read().players.filter(p => p.isBot).length, 8);
  assert.equal(await f.send(f.host, {type:'start'}), undefined);
  assert.ok(f.read().botAt > Date.now());
});

test('an existing lobby bot alarm survives chat and is rearmed on a cold join and early delivery', async t => {
  t.mock.timers.enable({apis:['Date'], now:10000});
  const f = await lobby(true);
  const settings = { ...f.read().settings };
  delete settings.autoFillBots;
  f.room.put('settings', settings);
  assert.equal(f.read().botAt, null);
  const third = f.socket('third');
  await f.http('third', {type:'join', team:'RR'});
  await f.room.alarm();
  const botAt = f.read().botAt;
  assert.ok(botAt >= Date.now() + 20000 && botAt <= Date.now() + 30000);
  const alarm = t.mock.method(f.ctx.storage, 'setAlarm');
  await f.send(f.host, {type:'chat', kind:'text', text:'hello'});
  assert.equal(alarm.mock.callCount(), 0);
  f.restore();
  await f.http('guest', {type:'join'});
  assert.deepEqual(alarm.mock.calls.map(call => call.arguments[0]), [botAt]);
  f.ctx.deadline = null;
  await f.room.alarm();
  assert.equal(f.ctx.deadline, botAt);
  t.mock.timers.tick(botAt - Date.now());
  await f.room.alarm();
  assert.equal(f.read().players.filter(p => p.isBot).length, 1);
  assert.ok(f.ctx.deadline > botAt);
  assert.equal(f.ctx.deadline, f.read().botAt);
  await f.room.webSocketClose(third);
  assert.equal(f.read().botAt, null);
  t.mock.timers.tick(30001);
  await f.room.alarm();
  assert.equal(f.read().players.filter(p => p.isBot).length, 1);
});

test('failed scheduling and a superseded write cannot suppress the next required alarm', async t => {
  t.mock.timers.enable({apis:['Date'], now:10000});
  const f = fixture();
  const state = deadline => ({status:'active', currentAuction:{status:'bidding', timerEndsAt:deadline}});
  let finishFirst;
  const set = t.mock.method(f.ctx.storage, 'setAlarm');
  set.mock.mockImplementationOnce(() => new Promise(resolve => { finishFirst = resolve; }));
  const first = f.room.schedule(state(20000));
  await f.room.schedule(state(30000));
  finishFirst();
  await first;
  await f.room.schedule(state(30000));
  set.mock.mockImplementationOnce(async () => { throw new Error('alarm storage failure'); });
  await assert.rejects(f.room.schedule(state(20000)), /storage failure/);
  await f.room.schedule(state(20000));
  assert.deepEqual(set.mock.calls.map(call => call.arguments[0]), [20000,30000,20000,20000]);
});

test('failed directory sync schedules recovery and a retried alarm restores the lot deadline', async t => {
  t.mock.timers.enable({apis:['Date'], now:10000});
  const f = await lobby();
  await f.send(f.host, {type:'start'});
  t.mock.method(f.room, 'mirror').mock.mockImplementationOnce(async () => { throw new Error('D1 unavailable'); });
  await assert.rejects(f.room.alarm(), /D1 unavailable/);
  assert.ok(f.read().dirty);
  assert.equal(f.ctx.deadline, Date.now() + 5000);
  t.mock.timers.tick(5000);
  f.restore();
  await f.room.alarm();
  assert.equal(f.read().dirty, null);
  assert.equal(f.ctx.deadline, f.read().currentAuction.timerEndsAt);
  assert.equal(f.directory.prepare('SELECT status FROM auctions').get().status, 'active');
});
test('human selection evicts bot atomically, host loss promotes an online human, kick survives restore',async () => {
  const f = await lobby();
  await f.send(f.host,{type:'addBot',team:'RCB'});
  assert.equal(await f.send(f.guest,{type:'team',team:'RCB'}),undefined);
  assert.ok(!f.read().roomTeams.some(t=>t.userId === 'bot_RCB'));
  f.room.put('players',f.read().players.map(p => ({...p,isOnline:true})));
  await f.room.webSocketClose(f.host);
  // Grace period preserves host until 10s deadline fires.
  assert.equal(f.read().hostId,'host');
  f.room.put('hostTransferAt', Date.now() - 1);
  await f.room.alarm();
  assert.equal(f.read().hostId,'guest');
  assert.match(await f.send(f.host,{type:'start'}),/host/);
  await f.send(f.guest,{type:'kick',target:'host'});
  assert.equal(f.host.code,4003);
  f.restore();
  assert.equal((await f.http('host',{type:'join'})).status,403);
});


test('manual bot additions, bids and alarm retries leave D1 history and directory counts stable', async t => {
  t.mock.timers.enable({apis:['Date'], now:10000});
  const priv = await lobby(false);
  t.mock.timers.tick(10001);
  await priv.room.alarm();
  assert.equal(priv.read().players.some(p => p.isBot), false);

  const f = await lobby(false);
  f.socket('third');
  await f.http('third', {type:'join', team:'RR'});
  await f.room.alarm();
  const rowsWritten = () => f.directory.prepare('SELECT total_changes() AS n').get().n;
  const baseline = rowsWritten();
  assert.equal(await f.send(f.host, {type:'addBot', team:'GT'}), undefined);
  t.mock.timers.tick(30001);
  await f.room.alarm();
  assert.ok(f.read().players.some(p=>p.isBot));
  assert.equal(rowsWritten(),baseline);
  assert.equal(f.directory.prepare('SELECT is_public FROM auctions').get().is_public,0);
  await f.send(f.host,{type:'start'});
  await f.room.alarm();
  const started = rowsWritten();
  await f.send(f.guest,{type:'bid',expectedPlayerId:f.read().currentAuction.playerId});
  await f.room.alarm();
  assert.equal(rowsWritten(),started);
  await f.send(f.host,{type:'end'});
  await f.room.alarm();
  const ended = rowsWritten();
  await f.room.alarm();
  assert.equal(rowsWritten(),ended);
  assert.deepEqual(f.directory.prepare('SELECT user_id FROM teams ORDER BY user_id').all().map(r=>r.user_id),['guest','host','third']);
});
test('a failed recovery alarm retries once and a restart restores a missing directory alarm', async t => {
  t.mock.timers.enable({apis:['Date'], now:10000});
  const f = await lobby();
  await f.send(f.host, {type:'start'});
  await f.room.alarm();
  f.room.put('currentAuction', {...f.read().currentAuction, timerEndsAt:null});
  f.ctx.deadline = null;
  const set = t.mock.method(f.ctx.storage, 'setAlarm');
  set.mock.mockImplementationOnce(async () => { throw Error('interrupted'); });
  set.mock.mockImplementationOnce(async () => { throw Error('offline'); }, 1);
  f.restore();
  assert.equal(f.read().currentAuction.status, 'paused');
  await assert.rejects(f.ctx.background, /offline/);
  assert.equal(set.mock.callCount(), 2);
  f.restore();
  assert.ok(f.read().dirty);
  await f.ctx.background;
  assert.equal(f.ctx.deadline, 11500);
  f.restore();
  assert.ok(f.read().dirty);
  await f.ctx.background;
  assert.equal(set.mock.callCount(), 3);
  t.mock.timers.tick(1500);
  await f.room.alarm();
  assert.equal(f.read().dirty, null);
  assert.equal(f.ctx.deadline, null);
  assert.equal(f.directory.prepare('SELECT status FROM auctions').get().status, 'paused');
});

test('restart replaces a late alarm but preserves an earlier wake-up', async t => {
  t.mock.timers.enable({apis:['Date'], now:10000});
  const f = await lobby();
  await f.send(f.host, {type:'start'});
  const deadline = f.read().currentAuction.timerEndsAt;
  const set = t.mock.method(f.ctx.storage, 'setAlarm');
  for (const alarm of [deadline - 1, deadline, deadline + 1]) {
    f.ctx.deadline = alarm;
    f.restore();
    assert.ok(f.read().dirty);
    await f.ctx.background;
    assert.equal(f.ctx.deadline, alarm > deadline ? 11500 : alarm);
  }
  assert.equal(set.mock.callCount(), 1);
});

test('a late alarm lookup cannot replace a newer schedule', async t => {
  const f = await lobby();
  let finish;
  t.mock.method(f.ctx.storage, 'getAlarm', () => new Promise(resolve => { finish = resolve; }));
  const set = t.mock.method(f.ctx.storage, 'setAlarm');
  f.restore();
  assert.ok(f.read().dirty);
  await f.send(f.host, {type:'start'});
  assert.equal(set.mock.callCount(), 1);
  finish(null);
  await f.ctx.background;
  assert.equal(set.mock.callCount(), 1);
});

for (const outcome of ['sold', 'unsold']) {
  test(`missing ${outcome} deadline advances once without repeating settlement`, async t => {
    t.mock.timers.enable({apis:['Date'], now:10000});
    const f = await lobby();
    await f.send(f.host, {type:'start'});
    const player = f.read().currentAuction.playerId;
    if (outcome === 'sold') assert.equal(await f.send(f.host, {type:'bid', expectedPlayerId:player}), undefined);
    t.mock.timers.tick(f.read().currentAuction.timerEndsAt - Date.now());
    await f.room.alarm();
    const saved = structuredClone(f.read());
    assert.equal(saved.currentAuction.status, outcome);
    delete saved.currentAuction.timerEndsAt;
    f.room.put('currentAuction', saved.currentAuction);
    f.ctx.deadline = null;
    f.restore();
    assert.equal(f.read().currentAuction.status, outcome);
    await f.ctx.background;
    assert.ok(f.ctx.deadline > 0 && f.ctx.deadline <= Date.now());
    f.ctx.deadline = null;
    f.restore();
    assert.equal(f.read().currentAuction.status, outcome);
    await f.ctx.background;
    assert.ok(f.ctx.deadline > 0 && f.ctx.deadline <= Date.now());
    await f.room.alarm();
    await f.room.alarm();
    assert.equal(f.read().currentIndex, 1);
    assert.equal(f.read().currentAuction.status, 'bidding');
    assert.deepEqual(f.read().roomTeams, saved.roomTeams);
    assert.deepEqual(f.read().messages, saved.messages);
  });
}

test('a conflicting settled result cannot advance by alarm or manager pass', async () => {
  const f = await lobby();
  await f.send(f.host, {type:'start'});
  await f.room.alarm();
  const playerId = f.read().currentAuction.playerId;
  const teams = structuredClone(f.read().roomTeams);
  for (const status of ['sold', 'unsold']) {
    f.room.put('currentAuction', {status, playerId, currentBid:2, highBidderId:'host', timerEndsAt:0});
    f.restore();
    assert.equal(f.read().currentAuction.timerEndsAt, null);
    await f.ctx.background;
    assert.equal(f.ctx.deadline, null);
    await f.room.alarm();
    assert.match(await f.send(f.host,{type:'pass',expectedPlayerId:playerId,expectedStatus:status}), /inconsistent/);
    assert.equal(f.read().currentIndex, 0);
    assert.deepEqual(f.read().roomTeams, teams);
  }
});

test('cold recovery pauses a broken bidding clock, syncs D1 and settles exactly once after host resume', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 10000 });
  const f = await lobby();
  await f.send(f.host, {type:'start'});
  const id = f.read().currentAuction.playerId;
  assert.equal(await f.send(f.host, {type:'bid', expectedPlayerId:id}), undefined);
  const teams = structuredClone(f.read().roomTeams);
  const live = f.read().currentAuction;
  f.room.put('currentAuction', {...live, timerEndsAt:null});
  f.room.put('botAt', 9999);
  f.restore();
  await f.room.alarm();
  await f.ctx.background;
  const paused = f.read();
  assert.equal(paused.currentAuction.status, 'paused');
  assert.equal(paused.currentAuction.remainingMs, 10000);
  assert.equal(paused.currentAuction.highBidderId, 'host');
  assert.equal(paused.currentAuction.currentBid, live.currentBid);
  assert.deepEqual(paused.roomTeams, teams);
  assert.equal(paused.botAt, null);
  assert.equal(f.ctx.deadline, null);
  assert.equal(f.directory.prepare('SELECT status FROM auctions').get().status, 'paused');
  assert.ok(f.guest.events.some(e => e.ops?.some(([path,value]) => path.join('.') === 'currentAuction.status' && value === 'paused')));
  f.restore();
  const writes = f.stateWrites();
  assert.equal(f.read().currentAuction.status, 'paused');
  assert.equal(f.stateWrites(), writes);
  await f.room.webSocketClose(f.host);
  f.host = f.socket('host');
  await f.http('host', {type:'join'});
  assert.equal(f.read().currentAuction.status, 'paused');
  assert.ok(await f.send(f.guest, {type:'resume'}));
  assert.ok(await f.send(f.guest, {type:'bid', expectedPlayerId:id}));
  assert.equal(await f.send(f.host, {type:'resume'}), undefined);
  assert.equal(f.read().currentAuction.timerEndsAt, 20000);
  assert.equal(await f.send(f.guest, {type:'bid', expectedPlayerId:id}), undefined);
  const bid = f.read().currentAuction.currentBid;
  t.mock.timers.tick(f.read().currentAuction.timerEndsAt - Date.now());
  await f.room.alarm();
  await f.room.alarm();
  assert.equal(f.read().currentAuction.status, 'sold');
  const winner = f.read().roomTeams.find(team => team.userId === 'guest');
  assert.equal(winner.squad.filter(p => p.id === id).length, 1);
  assert.equal(winner.budgetRemaining, 120 - bid);
  t.mock.timers.tick(5000);
  await f.room.alarm();
  assert.equal(f.read().currentIndex, 1);
  assert.equal(f.read().currentAuction.status, 'bidding');
});

test('a paused room preserves recoverable time and safely replaces missing remaining time', async () => {
  const f = await lobby();
  await f.send(f.host, {type:'start'});
  const live = {...f.read().currentAuction, status:'paused', pausedAt:10000, timerEndsAt:14250};
  f.room.put('currentAuction', live);
  f.restore();
  assert.equal(f.read().currentAuction.remainingMs, 4250);
  assert.equal(f.read().currentAuction.pausedAt, 10000);
  await f.ctx.background;
  f.room.put('currentAuction', {...live, timerEndsAt:null, remainingMs:'broken'});
  f.restore();
  assert.equal(f.read().currentAuction.remainingMs, 10000);
  assert.equal(f.read().currentAuction.pausedAt, null);
  await f.ctx.background;
});

test('valid overdue lots still settle after a restart', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 10000 });
  const f = await lobby();
  await f.send(f.host, {type:'start'});
  t.mock.timers.tick(16000);
  f.restore();
  await f.room.alarm();
  assert.equal(f.read().currentAuction.status, 'unsold');
});

test('both legacy entry points reject conflicting results even with valid timers', async () => {
  const f = await lobby();
  await f.send(f.host, {type:'start'});
  const room = f.read();
  const teams = Object.fromEntries(room.roomTeams.map(t => [t.id,t]));
  const unknown = fixture();
  unknown.directory.prepare('INSERT INTO legacy_room_parts VALUES(?,0,1,?)').run(room.id, JSON.stringify({...room, auctionType:'unknown'}));
  await assert.rejects(unknown.room.restoreLegacy(room.id), /Unknown auction type/);
  for (const status of ['sold','unsold']) {
    const live = {...room.currentAuction, status, currentBid:2, highBidderId:'host'};
    assert.throws(() => convertLegacyRoom(room.id, {room, live, teams}), /Cannot verify/);
    const staged = fixture();
    staged.directory.prepare('INSERT INTO legacy_room_parts VALUES(?,0,1,?)').run(room.id, JSON.stringify({...room, currentAuction:live}));
    await assert.rejects(staged.room.restoreLegacy(room.id), /Cannot verify/);
    assert.equal(staged.read().id, undefined);
  }
});

test('legacy import and staged restoration recover broken timers without starting bots', async () => {
  const f = await lobby();
  await f.send(f.host, {type:'addBot', team:'GT'});
  await f.send(f.host, {type:'start'});
  const old = f.read();
  const teams = Object.fromEntries(old.roomTeams.map(t => [t.id,t]));
  for (const timerEndsAt of [undefined, null, 0, -1, 'invalid']) {
    const live = {...old.currentAuction, timerEndsAt};
    const converted = convertLegacyRoom(old.id, {room:old, live, teams});
    assert.equal(converted.currentAuction.status, 'paused');
    assert.equal(converted.currentAuction.playerId, live.playerId);
    assert.equal(converted.currentAuction.remainingMs, 10000);
  }
  const staged = fixture();
  const room = {...old, currentAuction:{...old.currentAuction, timerEndsAt:null}};
  staged.directory.prepare('INSERT INTO legacy_room_parts VALUES(?,0,1,?)').run(old.id, JSON.stringify(room));
  const restored = await staged.room.restoreLegacy(old.id);
  assert.equal(restored.currentAuction.status, 'paused');
  assert.equal(restored.botAt, null);
  assert.deepEqual(restored.roomTeams, old.roomTeams);
});

test('staged active room restores missing settings before scheduling a bot', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 10000 });
  const f = fixture();
  await f.http('host', {type:'create', team:'MI', auctionType:'mini'});
  const host = f.socket('host');
  assert.equal(await f.send(host, {type:'addBot', team:'CSK'}), undefined);
  assert.equal(await f.send(host, {type:'start'}), undefined);
  const old = structuredClone(f.read());
  delete old.settings;
  const restored = fixture();
  restored.directory.prepare('INSERT INTO legacy_room_parts VALUES(?,0,1,?)').run(old.id, JSON.stringify(old));
  const room = await restored.room.restoreLegacy(old.id);
  assert.deepEqual(room.settings, {budget:130, bidTimer:10});
  assert.ok(room.botAt > Date.now() && room.botAt < room.currentAuction.timerEndsAt);
  assert.deepEqual(room.currentAuction, old.currentAuction);
  restored.restore();
  assert.deepEqual(restored.read().settings, room.settings);
});

test('cold load fills missing mode defaults without writing or overriding custom settings', async () => {
  const f = fixture();
  assert.equal((await f.http('host', {type:'create', auctionType:'hundred'})).status, 200);
  f.room.put('settings', {bidTimer: 15, autoFillBots: false});
  f.restore();
  const writes = f.stateWrites();
  assert.deepEqual(f.read().settings, {budget: 2.05, bidTimer: 15, autoFillBots: false});
  assert.equal(f.stateWrites(), writes);
  f.room.put('settings', {budget: '2.1', bidTimer: null});
  f.restore();
  assert.deepEqual(f.read().settings, {budget: 2.1, bidTimer: 10});
});

test('staged legacy room retains its code, roster, purse and paused lot after restore', async () => {
  const f = await lobby();
  await f.send(f.host,{type:'start'});
  await f.send(f.host,{type:'pause'});
  const old = f.read();
  const staged = convertLegacyRoom(old.id,{room:old,live:old.currentAuction,teams:Object.fromEntries(old.roomTeams.map(t=>[t.id,t]))});
  const migrated = fixture();
  migrated.directory.prepare('INSERT INTO legacy_room_parts VALUES(?,0,1,?)').run(old.id,JSON.stringify(staged));
  const res = await migrated.http('guest',{type:'summary'});
  assert.equal(res.status,200);
  migrated.restore();
  assert.equal(migrated.read().currentAuction.playerId,old.currentAuction.playerId);
  assert.equal(migrated.read().currentAuction.remainingMs,old.currentAuction.remainingMs);
  assert.deepEqual(migrated.read().roomTeams,old.roomTeams);
  await migrated.room.alarm();
  assert.equal(migrated.directory.prepare('SELECT count(*) AS n FROM legacy_room_parts').get().n,0);
});

test('directory retry preserves history and still repairs changed data without updating the legacy counter', async () => {
  const f = await lobby();
  const legacyCounter = () => f.directory.prepare('SELECT * FROM platform_stats').all();
  const originalCounter = legacyCounter();
  await f.send(f.host, {type:'start'});
  await f.send(f.host, {type:'end'});
  await f.room.alarm();
  const completed = f.read();
  const count = () => f.directory.prepare('SELECT total_changes() AS n').get().n;
  const before = count();
  await f.room.mirror(completed);
  assert.equal(count() - before, 0);
  f.directory.exec("UPDATE auctions SET settings=NULL; UPDATE teams SET team_name='stale' WHERE user_id='guest'");
  const changed = count();
  await f.room.mirror(completed);
  assert.equal(count() - changed, 2);
  assert.ok(f.directory.prepare('SELECT settings FROM auctions').get().settings);
  assert.notEqual(f.directory.prepare("SELECT team_name FROM teams WHERE user_id='guest'").get().team_name, 'stale');
  assert.deepEqual(legacyCounter(), originalCounter);
});

test('pass votes reset on new bids and the current leader must consent', async () => {
  const f = await lobby();
  await f.send(f.host,{type:'start'});
  const playerId = f.read().currentAuction.playerId;
  const pass = {type:'pass',expectedPlayerId:playerId,expectedStatus:'bidding'};
  await f.send(f.guest,pass);
  await f.send(f.host,{type:'bid',expectedPlayerId:playerId});
  assert.equal(f.read().currentAuction.passes,null);
  await f.send(f.guest,pass);
  assert.equal(f.read().currentAuction.status,'bidding');
  await f.send(f.host,pass);
  assert.equal(f.read().currentAuction.status,'sold');
  assert.match(await f.send(f.host,pass),/changed/);
});
test('only the last host socket disconnect pauses a live lot and reconnect preserves remaining time',async t => {
  t.mock.timers.enable({apis:['Date'],now:30000});
  const f = await lobby();
  const second = f.socket('host');
  await f.send(f.host,{type:'start'});
  t.mock.timers.tick(2000);
  f.restore();
  await f.room.webSocketClose(f.host);
  assert.equal(f.read().currentAuction.status,'bidding');
  await f.room.webSocketClose(second);
  assert.equal(f.read().currentAuction.remainingMs,13000);
  t.mock.timers.tick(10000);
  f.socket('host');
  await f.http('host',{type:'join'});
  assert.equal(f.read().currentAuction.timerEndsAt,Date.now()+13000);
  assert.equal(f.read().players.find(p => p.id === 'host').isOnline, true);
  await f.room.alarm();
  assert.equal(f.ctx.deadline, Date.now()+13000);
  const deadline = f.ctx.deadline;
  await f.http('host',{type:'join'});
  assert.equal(f.ctx.deadline, deadline);
});
for (const outcome of ['sold', 'unsold', 'final']) {
  test(`unattended ${outcome} lot settles once and mirrors the correct status after restart`, async t => {
    t.mock.timers.enable({ apis: ['Date'], now: 10000 });
    const f = await lobby();
    if (outcome === 'final') f.room.put('playerOrder', f.read().playerOrder.slice(0, 1));
    await f.send(f.host, { type: 'start' });
    await f.room.alarm();
    const status = () => f.directory.prepare('SELECT status FROM auctions').get().status;
    const tickAlarm = async () => {
      t.mock.timers.tick(f.ctx.deadline - Date.now());
      await f.room.alarm();
    };
    assert.equal(status(), 'active');
    const firstPlayer = f.read().currentAuction.playerId;
    const initialTeams = structuredClone(f.read().roomTeams);
    if (outcome !== 'unsold') {
      assert.equal(await f.send(f.host, { type: 'bid', expectedPlayerId: firstPlayer }), undefined);
    }
    const winningBid = f.read().currentAuction.currentBid;
    await tickAlarm();
    const settled = f.read();
    assert.equal(settled.currentAuction.status, outcome === 'unsold' ? 'unsold' : 'sold');
    assert.equal(settled.currentIndex, 0);
    assert.equal(settled.currentAuction.playerId, firstPlayer);
    assert.equal(settled.botAt, null);
    if (outcome === 'unsold') {
      assert.deepEqual(settled.roomTeams, initialTeams);
    } else {
      assert.equal(settled.roomTeams[0].squad.at(-1).id, firstPlayer);
      assert.equal(settled.roomTeams[0].budgetRemaining, initialTeams[0].budgetRemaining - winningBid);
    }
    const settledTeams = structuredClone(settled.roomTeams);
    const announcementDeadline = f.ctx.deadline;
    await f.room.webSocketClose(f.host);
    await f.room.webSocketClose(f.guest);
    assert.equal(f.ctx.deadline, announcementDeadline);
    assert.equal(status(), 'active');
    f.restore();
    await tickAlarm();
    const inactive = f.read();
    assert.deepEqual(inactive.roomTeams, settledTeams);
    assert.equal(inactive.botAt, null);
    assert.equal(f.ctx.deadline, null);
    if (outcome === 'final') {
      assert.equal(inactive.status, 'completed');
      assert.equal(status(), 'completed');
      assert.equal(inactive.currentIndex, 0);
      assert.equal(inactive.currentAuction.playerId, firstPlayer);
      assert.equal(f.directory.prepare('SELECT COUNT(*) AS n FROM teams').get().n, 2);
      return;
    }
    assert.equal(status(), 'paused');
    assert.equal(inactive.currentAuction.status, 'paused');
    assert.equal(inactive.currentIndex, 1);
    assert.notEqual(inactive.currentAuction.playerId, firstPlayer);
    assert.equal(inactive.currentAuction.remainingMs, inactive.settings.bidTimer * 1000);
    f.socket('host');
    await f.http('host', { type: 'join' });
    assert.equal(f.read().currentAuction.status, 'bidding');
    assert.equal(f.read().currentAuction.playerId, inactive.currentAuction.playerId);
    assert.equal(f.read().currentAuction.timerEndsAt, Date.now() + inactive.currentAuction.remainingMs);
    await tickAlarm();
    assert.equal(status(), 'active');
    assert.deepEqual(f.read().roomTeams, settledTeams);
    assert.equal(f.ctx.deadline, f.read().currentAuction.timerEndsAt);
  });
}

test('a failed pause mirror remains recoverable after Durable Object restart', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 10000 });
  const f = await lobby();
  await f.send(f.host, { type: 'addBot', team: 'RCB' });
  await f.send(f.host, { type: 'start' });
  await f.room.alarm();
  const active = structuredClone(f.read());
  assert.ok(active.botAt);
  await f.room.webSocketClose(f.guest);
  await f.room.webSocketClose(f.host);
  const paused = structuredClone(f.read());
  const status = () => f.directory.prepare('SELECT status FROM auctions').get().status;
  assert.equal(paused.currentAuction.status, 'paused');
  assert.equal(paused.botAt, null);
  assert.equal(status(), 'active');
  t.mock.method(f.room, 'mirror').mock.mockImplementationOnce(async () => { throw new Error('D1 unavailable'); });
  await assert.rejects(f.room.alarm(), /D1 unavailable/);
  assert.equal(f.read().dirty, paused.dirty);
  assert.equal(f.ctx.deadline, Date.now() + 5000);
  f.restore();
  t.mock.timers.tick(5000);
  await f.room.alarm();
  assert.equal(status(), 'paused');
  assert.equal(f.read().dirty, null);
  assert.equal(f.ctx.deadline, null);
  assert.deepEqual(f.read().currentAuction, paused.currentAuction);
  assert.deepEqual(f.read().roomTeams, active.roomTeams);
  f.socket('host');
  await f.http('host', { type: 'join' });
  assert.equal(f.read().currentAuction.playerId, active.currentAuction.playerId);
  assert.equal(f.read().currentIndex, active.currentIndex);
  assert.equal(f.read().currentAuction.timerEndsAt, Date.now() + paused.currentAuction.remainingMs);
  assert.ok(f.read().botAt);
  await f.room.alarm();
  assert.equal(status(), 'active');
  assert.equal(f.ctx.deadline, f.read().botAt);
});

test('reconnecting while a paused directory snapshot is in flight preserves the newer status after restart', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 10000 });
  const f = await lobby();
  await f.send(f.host, { type: 'start' });
  await f.room.alarm();
  const active = structuredClone(f.read());
  t.mock.timers.tick(2000);
  await f.room.webSocketClose(f.guest);
  await f.room.webSocketClose(f.host);
  const paused = f.read();
  assert.equal(paused.currentAuction.remainingMs, 13000);
  assert.equal(paused.botAt, null);
  const mirror = f.room.mirror.bind(f.room);
  let release;
  t.mock.method(f.room, 'mirror').mock.mockImplementationOnce(state =>
    new Promise(resolve => { release = resolve; }).then(() => mirror(state)));
  const syncing = f.room.alarm();
  while (!release) await Promise.resolve();
  f.socket('host');
  await f.http('host', { type: 'join' });
  release();
  await syncing;
  const status = () => f.directory.prepare('SELECT status FROM auctions').get().status;
  assert.equal(status(), 'paused');
  assert.equal(f.read().currentAuction.status, 'bidding');
  assert.ok(f.read().dirty);
  assert.ok(f.ctx.deadline <= f.read().currentAuction.timerEndsAt);
  f.restore();
  await f.room.alarm();
  assert.equal(status(), 'active');
  assert.equal(f.read().dirty, null);
  assert.equal(f.read().currentIndex, active.currentIndex);
  assert.equal(f.read().currentAuction.playerId, active.currentAuction.playerId);
  assert.equal(f.read().currentAuction.timerEndsAt, Date.now() + 13000);
  assert.equal(f.ctx.deadline, f.read().currentAuction.timerEndsAt);
  assert.deepEqual(f.read().roomTeams, active.roomTeams);
});

test('an archived directory row blocks join and summary even when legacy data is staged', async () => {
  const f = fixture();
  f.directory.prepare(`INSERT INTO auctions(id, status, created_at) VALUES ('ABC123', 'archived', 10000)`).run();
  f.directory.prepare("INSERT INTO legacy_room_parts VALUES ('ABC123', 0, 1, ?)").run('{"id":"ABC123","status":"waiting"}');
  for (const action of [{ type: 'join', name: 'Manager' }, { type: 'summary' }]) {
    const response = await f.http('host', action);
    assert.equal(response.status, 410);
    assert.equal((await response.json()).code, 'ROOM_ARCHIVED');
  }
  assert.deepEqual(f.read(), {});
  assert.equal(f.stateWrites(), 0);
  assert.ok(f.ctx.deadline == null);
  assert.equal(f.directory.prepare('SELECT status FROM auctions').get().status, 'archived');
  assert.equal(f.directory.prepare('SELECT COUNT(*) AS count FROM legacy_room_parts').get().count, 1);
});

test('archived socket closes terminally while existing room connections require no directory lookups', async t => {
  const accepted = [];
  const originalPair = globalThis.WebSocketPair;
  const originalResponse = globalThis.Response;
  globalThis.WebSocketPair = class {
    constructor() {
      this.client = {};
      this.server = {
        send() {}, deserializeAttachment() { return this.data; },
        serializeAttachment(data) { this.data = data; },
        close(code, reason) { accepted.push({ code, reason }); },
      };
    }
  };
  globalThis.Response = class extends originalResponse {
    constructor(body, options) {
      super(body, options?.status === 101 ? { ...options, status: 200 } : options);
      if (options?.status === 101) Object.defineProperty(this, 'status', { value: 101 });
    }
  };
  t.after(() => {
    globalThis.WebSocketPair = originalPair;
    globalThis.Response = originalResponse;
  });
  const connect = f => f.room.fetch(new Request('https://room/ws/room/ABC123', { headers: { 'X-Room-User': 'host' } }));

  const archived = fixture();
  archived.directory.prepare("INSERT INTO auctions(id, status, created_at) VALUES ('ABC123', 'archived', 10000)").run();
  archived.directory.prepare("INSERT INTO legacy_room_parts VALUES ('ABC123', 0, 1, '{}')").run();
  assert.equal((await connect(archived)).status, 101);
  assert.deepEqual(accepted, [{ code: 4004, reason: 'Auction archived' }]);
  assert.equal(archived.stateWrites(), 0);
  assert.equal(archived.directoryStatements.length, 2);

  const fresh = fixture();
  assert.equal((await fresh.http('host', { type: 'create', name: 'Host', team: 'MI', auctionType: 'mega' })).status, 200);
  assert.equal(fresh.directoryStatements.length, 0);
  const active = await lobby();
  await active.send(active.host, { type: 'start' });
  assert.equal(active.directoryStatements.length, 0);
  active.restore();
  assert.equal((await connect(active)).status, 101);
  assert.equal((await active.http('guest', { type: 'join' })).status, 200);
  assert.equal((await active.http('host', { type: 'summary' })).status, 200);
  await active.send(active.host, { type: 'pause' });
  assert.equal(active.read().currentAuction.status, 'paused');
  assert.equal((await connect(active)).status, 101);
  assert.equal(active.read().currentAuction.status, 'paused');
  assert.equal(active.directoryStatements.length, 0);
  assert.equal(accepted.length, 1);
});

test('hot bundle migrates legacy waiting/active/paused/completed rooms atomically and never dual-writes', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 10000 });
  for (const status of ['waiting', 'active', 'paused', 'completed']) {
    const f = await lobby();
    if (status === 'active' || status === 'paused' || status === 'completed') {
      await f.send(f.host, { type: 'start' });
    }
    if (status === 'paused') await f.send(f.host, { type: 'pause' });
    if (status === 'completed') await f.send(f.host, { type: 'end' });
    const snapshot = structuredClone(f.read());

    // Convert current room back to legacy individual-row storage to simulate a pre-bundle production room.
    const hotRow = f.ctx.storage.sql.exec("SELECT value FROM state WHERE key = 'hot'");
    assert.equal(hotRow.length, 1);
    const hot = JSON.parse(hotRow[0].value);
    f.ctx.storage.transactionSync(() => {
      for (const [k, v] of Object.entries(hot)) {
        f.ctx.storage.sql.exec('INSERT INTO state (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, JSON.stringify(v));
      }
      f.ctx.storage.sql.exec("DELETE FROM state WHERE key = 'hot'");
    });
    f.restore();

    // Reading legacy room does not fail or alter state.
    assert.deepEqual(f.read(), snapshot);
    assert.equal(f.ctx.storage.sql.exec("SELECT key FROM state WHERE key = 'hot'").length, 0);

    // Next write atomically migrates to `hot` and removes all 4 legacy keys.
    await f.send(f.host, { type: 'chat', text: 'check migration', kind: 'text' });
    assert.equal(f.ctx.storage.sql.exec("SELECT key FROM state WHERE key = 'hot'").length, 1);
    assert.equal(f.ctx.storage.sql.exec("SELECT key FROM state WHERE key IN ('currentAuction','botAt','currentIndex','dirty')").length, 0);

    // Restart preserves exact migrated state with zero legacy rows.
    f.restore();
    assert.deepEqual(f.read().currentAuction, snapshot.currentAuction);
    assert.equal(f.read().currentIndex, snapshot.currentIndex);
    assert.equal(f.read().botAt, snapshot.botAt);
    assert.equal(f.read().status, snapshot.status);
  }
});

test('hot bundle rollback after bids and settlements restores exact latest legacy state', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 10000 });
  const f = await lobby();
  await f.send(f.host, { type: 'start' });
  const firstId = f.read().currentAuction.playerId;
  await f.send(f.guest, { type: 'bid', expectedPlayerId: firstId });
  t.mock.timers.tick(f.read().currentAuction.timerEndsAt - Date.now());
  await f.room.alarm(); // settle sold
  assert.equal(f.read().currentAuction.status, 'sold');
  t.mock.timers.tick(f.read().currentAuction.timerEndsAt - Date.now());
  await f.room.alarm(); // advance to lot 2
  const secondId = f.read().currentAuction.playerId;
  assert.notEqual(secondId, firstId);
  await f.send(f.host, { type: 'bid', expectedPlayerId: secondId });

  // Confirm no legacy rows exist before rollback.
  assert.equal(f.ctx.storage.sql.exec("SELECT key FROM state WHERE key IN ('currentAuction','botAt','currentIndex','dirty')").length, 0);
  const latest = structuredClone(f.read());

  // Atomic rollback procedure: unpack `hot` into legacy keys and delete `hot`.
  f.ctx.storage.transactionSync(() => {
    const row = f.ctx.storage.sql.exec("SELECT value FROM state WHERE key = 'hot'")[0];
    const hot = JSON.parse(row.value);
    for (const key of ['currentAuction', 'botAt', 'currentIndex', 'dirty']) {
      f.ctx.storage.sql.exec('INSERT INTO state (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, JSON.stringify(hot[key]));
    }
    f.ctx.storage.sql.exec("DELETE FROM state WHERE key = 'hot'");
  });

  f.restore();
  assert.equal(f.ctx.storage.sql.exec("SELECT key FROM state WHERE key = 'hot'").length, 0);
  assert.deepEqual(f.read().currentAuction, latest.currentAuction);
  assert.equal(f.read().currentIndex, latest.currentIndex);
  assert.equal(f.read().botAt, latest.botAt);
  assert.equal(f.read().dirty, latest.dirty);
  assert.deepEqual(f.read().roomTeams, latest.roomTeams);
});

test('non-host presence flicker skips SQLite writes while still broadcasting updates', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 10000 });
  const f = await lobby();
  await f.send(f.host, { type: 'start' });
  await f.room.alarm(); // flush directory
  const writesBefore = f.stateWrites();
  const hostEventsBefore = f.host.events.length;
  const setAlarm = t.mock.method(f.ctx.storage, 'setAlarm');

  await f.room.webSocketClose(f.guest);
  assert.equal(f.read().players.find(p => p.id === 'guest').isOnline, false);
  assert.equal(f.host.events.length, hostEventsBefore + 1);
  assert.equal(f.host.events.at(-1).type, 'PRESENCE_UPDATE');

  // Reconnect guest via new socket & join.
  const guest2 = f.socket('guest');
  assert.equal(guest2.readyState, 1);
  const r = structuredClone(f.read());
  const { presence } = await import('../cloudflare/room.js');
  const type = presence(r, 'guest', true, Date.now());
  await f.room.save(f.read(), r, type);
  assert.equal(f.read().players.find(p => p.id === 'guest').isOnline, true);

  assert.equal(f.stateWrites(), writesBefore);
  assert.equal(setAlarm.mock.callCount(), 0);
});

test('dirty coalescing uses a fixed 1500ms window and never slides forward', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 10000 });
  const f = await lobby(true);
  // First dirty event sets dirtyAt = now + 1500.
  const d1 = f.read().dirtyAt;
  assert.equal(d1, 11500);
  // A second dirty event 700ms later must NOT slide dirtyAt forward.
  t.mock.timers.tick(700);
  await f.http('third', { type: 'join', name: 'Third', team: 'RR' });
  assert.equal(f.read().dirtyAt, d1);
  assert.equal(f.ctx.deadline, d1);
  // Restart preserves dirtyAt.
  f.restore();
  assert.equal(f.read().dirtyAt, d1);
});

test('dirty-only alarm skips save() and avoids duplicate setAlarm()', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 10000 });
  const f = await lobby(true);
  const saveSpy = t.mock.method(f.room, 'save');
  const setAlarm = t.mock.method(f.ctx.storage, 'setAlarm');
  const writesBefore = f.stateWrites();
  t.mock.timers.tick(1500);
  await f.room.alarm();
  assert.equal(saveSpy.mock.callCount(), 0);
  assert.equal(setAlarm.mock.callCount(), 0); // no future deadline -> deleteAlarm
  assert.equal(f.stateWrites() - writesBefore, 1); // only clearing dirty in hot row
  assert.equal(f.read().dirty, null);
  assert.equal(f.read().dirtyAt, null);
});

test('cold wake after hibernation hydrates presence and still pauses on last host disconnect', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 10000 });
  const f = await lobby();
  await f.send(f.host, { type: 'start' });
  await f.room.alarm();
  // Simulate hibernation eviction before the host socket closes.
  f.restore();
  await f.room.webSocketClose(f.host);
  assert.equal(f.read().currentAuction.status, 'paused');
  assert.equal(f.read().players.find(p => p.id === 'host').isOnline, false);
  assert.equal(f.read().players.find(p => p.id === 'guest').isOnline, true);
});
