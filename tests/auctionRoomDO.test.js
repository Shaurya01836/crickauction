import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { convertLegacyRoom } from '../cloudflare/importLegacyRooms.mjs';
import { DatabaseSync } from 'node:sqlite';
import { AuctionRoomDO } from '../cloudflare/AuctionRoomDO.js';
import { getPlayerByOrderIndex } from '../src/lib/auctionRules.js';
import { isOverseasPlayer } from '../src/lib/auctionDisplay.js';
import { auctionReactions, reactionCooldownMs } from '../src/lib/auctionReactions.js';

function fixture() {
  const sqlite = new DatabaseSync(':memory:');
  const sockets = [];
  const directoryStatements = [];
  const ctx = {
    acceptWebSocket(ws) { sockets.push(ws); },
    getWebSockets: uid => sockets.filter(s => !uid || s.uid === uid),
    storage: { sql: { exec: (sql,...args) => sqlite.prepare(sql).all(...args) },
      transactionSync(fn) { sqlite.exec('BEGIN'); try { fn(); sqlite.exec('COMMIT'); } catch (e) { sqlite.exec('ROLLBACK'); throw e; } },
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
    assert.equal(await f.send(f.host, {type:'chat', kind:'text', text:'message ' + i}), undefined);
  }
  assert.equal(f.guest.events.at(-1).message.text, 'message 9');
  assert.equal(f.ctx.deadline, originalDeadline);
  checkWrites(10, 0);
  const events = f.guest.events.length;
  for (let i = 0; i < 3; i++) assert.equal((await f.http('guest', {type:'join', team:'CSK'})).status, 200);
  assert.equal(f.guest.events.length, events);
  checkWrites(0, 0);
  t.mock.timers.tick(8000);
  const id = f.read().currentAuction.playerId;
  assert.equal(await f.send(f.host, {type:'bid', expectedPlayerId:id, amount:10}), undefined);
  assert.ok(f.ctx.deadline > originalDeadline);
  assert.equal(f.ctx.deadline, f.read().currentAuction.timerEndsAt);
  checkWrites(1, 1);
  t.mock.timers.tick(f.ctx.deadline - Date.now());
  await f.room.alarm();
  assert.equal(f.read().currentAuction.status, 'sold');
  assert.equal(f.ctx.deadline, Date.now() + 5000);
  checkWrites(4, 1);
});

test('chat and a repeat join during directory sync preserve broadcasts and the bid deadline', async t => {
  t.mock.timers.enable({apis:['Date'], now:10000});
  const f = await lobby();
  await f.send(f.host, {type:'start'});
  const firstSync = f.ctx.deadline;
  const auctionDeadline = f.read().currentAuction.timerEndsAt;
  const alarm = t.mock.method(f.ctx.storage, 'setAlarm');
  const writes = f.stateWrites();
  for (let i = 0; i < 10; i++) {
    t.mock.timers.tick(5);
    assert.equal(await f.send(f.host, {type:'chat', kind:'text', text:'pending ' + i}), undefined);
    assert.equal(f.guest.events.at(-1).message.text, 'pending ' + i);
  }
  t.mock.timers.tick(5);
  assert.equal((await f.http('guest', {type:'join'})).status, 200);
  assert.deepEqual([f.stateWrites() - writes, alarm.mock.callCount()], [10, 0]);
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

test('cloud Mini rejects trade commands without changing squads', async () => {
  const f = fixture();
  await f.http('host',{type:'create',team:'MI',auctionType:'mini'});
  await f.http('guest',{type:'join',team:'CSK'});
  const host = f.socket('host'), guest = f.socket('guest');
  const squads = structuredClone(f.read().roomTeams);
  const requested = squads.find(team => team.teamId === 'CSK').squad[0];
  assert.ok(await f.send(host,{type:'trade',toTeamId:'CSK',offerPlayerIds:[],requestPlayerIds:[requested.id]}));
  assert.ok(await f.send(guest,{type:'answerTrade',id:'old-offer',accept:true}));
  assert.deepEqual(f.read().roomTeams, squads);
});
