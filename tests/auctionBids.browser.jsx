import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuctionProvider } from '../src/contexts/AuctionContext.jsx';
import AuctionRoom from '../src/pages/AuctionRoom.jsx';
import { createRoom, command } from '../cloudflare/room.js';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const sent = [];
const spoken = [];
let socket;
window.speechSynthesis.speak = utterance => spoken.push(utterance.text);
window.WebSocket = class {
  static OPEN = 1;
  readyState = 1;
  constructor() { socket = this; }
  send(data) { sent.push(JSON.parse(data)); }
  close() { this.readyState = 3; }
};
const receive = data => socket.onmessage({ data: JSON.stringify(data) });
const check = (ok, message) => { if (!ok) throw Error(message); };
function button(label, disabled) {
  const control = [...document.querySelectorAll('button')].find(b => b.textContent.startsWith(label));
  check(control && control.disabled === disabled, 'Expected ' + label + ' disabled=' + disabled);
  return control;
}

async function run() {
  const room = createRoom('ABC123', 'a', { team: 'MI', auctionType: 'mega' }, Date.now());
  command(room, 'b', { type: 'join', team: 'CSK' }, Date.now());
  command(room, 'a', { type: 'start' }, Date.now());
  const snapshot = (offset = 0) => receive({ type: 'ROOM_SNAPSHOT', room, serverNow: Date.now() + offset });
  function update() {
    receive({ type: 'BID_PLACED', ops: [[['currentAuction'], room.currentAuction]] });
  }
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  root.render(
    <MemoryRouter initialEntries={['/auction/ABC123']}>
      <AuctionProvider><Routes><Route path="/auction/:id" element={<AuctionRoom />} /></Routes></AuctionProvider>
    </MemoryRouter>
  );
  await wait(300);
  snapshot();
  await wait(150);
  button('PLACE BID', false).click();
  await wait(30);
  button('PLACING BID', true).click();
  check(sent.length === 1, 'duplicate bid');
  command(room, 'b', sent[0], Date.now());
  update();
  await wait(50);
  button('PLACE BID', false).click();
  await wait(30);
  receive({ type: 'ACK', requestId: sent[0].requestId, error: 'Bid is no longer valid.' });
  await wait(1100);
  button('PLACING BID', true);
  check(spoken.at(-1)?.startsWith('CSK,'), 'auctioneer announced an unconfirmed bid');
  check(!document.body.textContent.includes('Bid is no longer valid.'), 'stale error');
  command(room, 'a', sent[1], Date.now());
  update();
  await wait(50);
  button('LEADING BIDDER', true);
  command(room, 'b', { ...sent[1], amount: null }, Date.now());
  room.currentAuction.timerEndsAt = Date.now() + 100;
  update();
  await wait(250);
  button('BIDDING CLOSED', true);
  room.currentAuction.timerEndsAt = Date.now() + 10000;
  update();
  await wait(50);
  button('PLACE BID', false).click();
  await wait(50);
  socket.close();
  socket.onclose({ code: 1006, reason: 'network lost' });
  await wait(50);
  button('RECONNECTING', true);
  await wait(800);
  // The first clock estimate closes bidding early. Restore the same lot with a corrected clock.
  room.currentAuction.timerEndsAt = Date.now() + 2000;
  snapshot(2000);
  await wait(80);
  button('BIDDING CLOSED', true);
  async function restorePage() {
    const old = socket;
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    await wait(80);
    check(socket !== old && old.readyState === 3, 'socket was not replaced');
    button('RECONNECTING', true).click();
  }
  await restorePage();
  snapshot();
  await wait(50);
  button('PLACE BID', false);
  // Restore again while an earlier expiry timer is still running.
  await restorePage();
  snapshot(-1200);
  await wait(2000);
  button('PLACE BID', false);
  await wait(1200);
  button('BIDDING CLOSED', true);
  check(sent.map(m => m.type).join() === 'bid,bid,bid', 'unexpected retry or replay');
  root.unmount();
}

run().then(() => { document.body.textContent = 'PASS'; }, error => { document.body.textContent = error.stack; });
