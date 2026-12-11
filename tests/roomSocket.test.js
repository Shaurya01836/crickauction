import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../src/lib/roomSocket.js', import.meta.url), 'utf8')
  .replace(/^import .*\r?\n/, '')
  .replaceAll('export ', '')
  .replace('import.meta.env?.VITE_DIRECTORY_API_URL', 'undefined');

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

function fixture(getIdToken = async () => 'token') {
  const listeners = new Map();
  const timers = new Map();
  const sockets = [];
  const states = [];
  const closes = [];
  let timerId = 0;
  let now = 0;
  class FakeSocket {
    static OPEN = 1;
    constructor(url, protocols) {
      this.protocols = Array.from(protocols);
      this.readyState = FakeSocket.OPEN;
      sockets.push(this);
    }
    send(data) { this.sent = JSON.parse(data); }
    close() { this.readyState = 2; }
    closeEvent(code = 1006) {
      this.readyState = 3;
      this.onclose({ code, reason: 'closed' });
    }
    event(event) { this.onmessage({ data: JSON.stringify(event) }); }
    snapshot(version) {
      this.event({ type: 'ROOM_SNAPSHOT', room: { version, messages: [] }, serverNow: now });
    }
  }
  const window = {
    location: { origin: 'https://example.test' },
    addEventListener: (name, callback) => listeners.set(name, callback),
    removeEventListener: name => listeners.delete(name),
  };
  const connect = vm.runInNewContext(source + '\nopenRoom', {
    window, URL, Date: { now: () => now }, WebSocket: FakeSocket, crypto,
    Math: Object.assign(Object.create(Math), { random: () => 0 }),
    auth: { authStateReady: async () => {}, currentUser: { getIdToken } },
    setTimeout(callback, delay) { timers.set(++timerId, { callback, delay }); return timerId; },
    clearTimeout: id => timers.delete(id),
  });
  const connection = connect('ABC123', room => states.push(room.version), (...args) => closes.push(args));
  return {
    connection, sockets, states, closes, listeners, timers,
    hide: () => listeners.get('pagehide')(),
    restore: () => listeners.get('pageshow')({ persisted: true }),
    async runRetry(expectedDelay) {
      assert.equal(timers.size, 1);
      const [id, { callback, delay }] = [...timers][0];
      assert.equal(delay, expectedDelay);
      timers.delete(id);
      now += delay;
      callback();
      await flush();
    },
  };
}

test('a replaced socket cannot publish stale state, reject a current bid or start a retry', async () => {
  const f = fixture();
  await flush();
  const old = f.sockets[0];
  old.snapshot(1);
  const oldChat = assert.rejects(f.connection.send({ type: 'chat' }), /Disconnected/);
  f.hide();
  await oldChat;
  assert.equal(old.readyState, 2);
  f.restore();
  f.restore();
  await flush();
  const replacement = f.sockets[1];
  replacement.snapshot(2);
  const bid = f.connection.send({ type: 'bid' });

  old.snapshot(99);
  old.event({ type: 'ROOM_UPDATE', ops: [[['version'], 100]] });
  old.event({ type: 'ACK', requestId: replacement.sent.requestId, error: 'obsolete' });
  old.closeEvent(4003);

  replacement.event({ type: 'ACK', requestId: replacement.sent.requestId });
  await bid;
  replacement.event({ type: 'ROOM_UPDATE', ops: [[['version'], 3]] });
  assert.deepEqual(f.states, [1, 2, 3]);
  assert.equal(f.sockets.length, 2);
  assert.equal(f.timers.size, 0);
  assert.equal(f.closes.length, 0);

  const chat = assert.rejects(f.connection.send({ type: 'chat' }), /Disconnected/);
  replacement.closeEvent();
  await chat;
  await f.runRetry(400);
  assert.equal(f.sockets.length, 3);
  assert.equal(f.sockets[2].sent, undefined);
  f.connection.close();
  assert.equal(f.listeners.size, 0);
  assert.equal(f.sockets[2].readyState, 2);
});

for (const settle of ['resolve', 'reject']) {
  test('obsolete authentication cannot ' + settle + ' into a restored or closed subscription', async () => {
    for (const restore of [true, false]) {
      let settleOldAuth;
      const oldToken = new Promise((resolve, reject) => { settleOldAuth = settle === 'resolve' ? resolve : reject; });
      let attempts = 0;
      const f = fixture(() => ++attempts === 1 ? oldToken : Promise.resolve('new-token'));
      await flush();
      if (restore) {
        f.hide();
        f.restore();
        await flush();
        assert.deepEqual(f.sockets[0].protocols, ['auction', 'new-token']);
      } else {
        f.connection.close();
      }
      settleOldAuth(settle === 'resolve' ? 'old-token' : new Error('old auth failed'));
      await flush();
      assert.equal(f.sockets.length, restore ? 1 : 0);
      assert.equal(f.timers.size, 0);
      assert.equal(f.closes.length, 0);
      f.connection.close();
    }
  });
}
