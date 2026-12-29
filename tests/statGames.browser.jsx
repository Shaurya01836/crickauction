import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import StatAuction from '../src/features/mini-games/stat-auction/StatAuctionPage.jsx';
import StatDuel from '../src/features/mini-games/stat-duel/StatDuelPage.jsx';
import CricketGrid from '../src/features/mini-games/cricket-grid/pages/CricketGridPage.jsx';
import CareerPath from '../src/features/mini-games/career-path/pages/CareerPathPage.jsx';
import HigherOrLower from '../src/features/mini-games/higher-or-lower/pages/HigherOrLowerPage.jsx';
import OddOneOut from '../src/features/mini-games/odd-one-out/pages/OddOneOutPage.jsx';
import data from '../public/data/ipl-mini-games.json';
import { act as applyCommand, createBattle, startMatch, view, expireRound } from '../battles/game.js';

const check = (ok, message) => { if (!ok) throw Error(message); };
const find = selector => document.querySelector(selector);
let clock = 100000, socket, loads = 0, width = 390;
window.IS_REACT_ACT_ENVIRONMENT = true;
window.ticks = window.ribbons = window.clicks = 0;
Date.now = () => clock;
window.fetch = async () => { loads++; return {ok:true, json:async () => data}; };
window.WebSocket = class {
  static OPEN = 1;
  readyState = 1;
  sent = [];
  constructor(url) { this.path = url.pathname; socket = this; }
  send(raw) { this.sent.push(JSON.parse(raw)); }
  close() {}
};
window.matchMedia = query => ({
  matches: width >= parseInt(query.match(/min-width: (\d+)/)?.[1]),
  addEventListener() {}, removeEventListener() {},
});
const intervals = new Set();
window.setInterval = fn => { intervals.add(fn); return fn; };
window.clearInterval = fn => intervals.delete(fn);
const tick = () => act(async () => { for (const fn of [...intervals]) fn(); });
const click = selector => act(async () => find(selector).click());
const adCount = () => document.querySelectorAll('main aside').length;
// The browser fixture has no Tailwind stylesheet. Signal visibility after scrolling.
const observers = new Map();
window.IntersectionObserver = class {
  constructor(callback) { this.callback = callback; }
  observe(host) { this.host = host; observers.set(host, this.callback); }
  disconnect() { observers.delete(this.host); }
};

async function run() {
  // Stand in for the external ad script so the offline page doesn't trigger ad-block detection.
  document.head.append(Object.assign(document.createElement('script'), {type:'application/json', src:'adsbygoogle.js'}));
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  for (const [Game, game, seconds] of [[StatAuction,'stat-auction',20], [StatDuel,'stat-duel',12]]) {
    for (width of [390, 768, 1366]) {
      const room = createBattle(game, {uid:'a',name:'A'}, 0);
      room.members.push({uid:'b',name:'B'});
      startMatch(room, clock + (width === 390 ? 30000 : -30000));
      const before = loads;
      await act(async () => root.render(<MemoryRouter key={game+width} initialEntries={['/?battle=ABCDEF0123']}><Game /></MemoryRouter>));
      check(socket.path === '/' + game + '/ABCDEF0123', 'wrong battle URL');
      const send = () => act(async () => socket.onmessage({data:JSON.stringify({
        ...view(room, 0, room.deadline - seconds * 1000), online:[true,true],
      })}));
      await send();
      check(loads === before, '1v1 loaded solo data');
      check(find('[role=timer]').textContent.trim() === seconds+'s', 'clock skew');
      check(adCount() === (width === 1366 ? 2 : 1), 'playing ads');
      for (const [host, notify] of observers) {
        host.scrollIntoView({ block: 'center' });
        notify([{ isIntersecting: true, intersectionRatio: 1 }]);
      }
      const slots = [...document.querySelectorAll('main aside ins')].map(ins => ins.dataset.adSlot);
      if (width < 1280) {
        check(slots.join() === (width < 640 ? '8939145929' : '2064746191'), 'bottom ad slot');
        const ad = find('main aside ins');
        const space = window.innerHeight - ad.getBoundingClientRect().top;
        if (width < 640 && space < 270) {
          check(ad.style.height === (space >= 110 ? '100px' : '50px'), 'banner size');
        } else {
          check(ad.dataset.adFormat === 'auto', 'banner format');
        }
      } else {
        check(slots.join() === '3010374238,1697292566', 'desktop ad slots');
      }
      const auction = game === 'stat-auction';
      const buttons = [...document.querySelectorAll('main button')];
      const choice = auction ? buttons.findIndex(b => !b.disabled) : room.draw[0].answer;
      const button = auction ? buttons[choice] : buttons.find(b => b.textContent.trim().toLowerCase() === choice);
      await act(async () => button.click());
      const [command] = socket.sent;
      check(socket.sent.length === 1 && command.choice === choice &&
        applyCommand(room, 0, command, room.deadline - seconds * 1000), 'invalid pick command');
      await send();
      const ticks = window.ticks;
      clock += 2000;
      await tick();
      check(find('[role=timer]').textContent.trim() === (seconds-2)+'s' && ticks === window.ticks, 'locked timer');
      expireRound(room, room.deadline);
      await send();
      const late = find('main button:not(:disabled)');
      const clicks = window.clicks;
      clock += seconds * 1000;
      await act(async () => late.click());
      check(socket.sent.length === 1 && window.clicks === clicks, 'late pick before timer render');
      await tick();
      check(!find('main button:not(:disabled)'), 'pick enabled at zero');
      const ribbons = window.ribbons;
      while (room.phase === 'playing') expireRound(room, room.deadline);
      await send();
      check(find('[data-results]') && adCount() === (width === 1366 ? 2 : 0), 'results ads');
      if (auction) {
        check(document.body.textContent.split('· auto').length - 1 === 9, 'automatic purchase labels');
      } else if (width === 390) {
        check(window.ribbons === ribbons + 1, 'missing multiplayer celebration');
        const previous = socket;
        await act(async () => previous.onclose({code:1006}));
        await act(async () => new Promise(resolve => setTimeout(resolve, 600)));
        check(socket !== previous, 'socket did not reconnect');
        await send();
        check(find('[data-results]') && window.ribbons === ribbons + 1, 'repeated celebration');
        startMatch(room, clock);
        await send();
        await act(async () => [...document.querySelectorAll('main button')].find(b =>
          b.textContent.trim().toLowerCase() === room.draw[0].answer).click());
        check(applyCommand(room, 0, socket.sent[0], clock), 'rematch pick');
        while (room.phase === 'playing') expireRound(room, room.deadline);
        await send();
        check(window.ribbons === ribbons + 2, 'missing rematch celebration');
      }
    }
  }
  width = 390;
  for (const [Game, seconds, rounds] of [[StatAuction,20,5], [StatDuel,12,7]]) {
    await act(async () => root.render(<MemoryRouter key={seconds}><Game /></MemoryRouter>));
    const buy = 'main button:not(:disabled)';
    const initial = find(buy);
    const before = window.ribbons;
    check(initial && adCount() === 1, 'solo ready ' + document.body.innerText.slice(0,100));
    clock += seconds * 1000 + 50;
    await click(buy);
    check(find(buy) === initial, 'late pick accepted');
    await tick();
    for (let i = 1; i < rounds; i++) await click(buy);
    check(document.body.textContent.includes(seconds === 20 ? '· auto' : 'Time out') && !adCount(), 'timeout or solo results ads');
    const count = window.ribbons;
    if (seconds === 20) check(count === before + 1, 'missing win celebration');
    await click('header button');
    await click('header button');
    check(window.ribbons === count, 'duplicate celebration');
    await click(buy);
    check(adCount() === 1, 'replay ad');
    if (seconds === 20) {
      for (let i = 0; i < rounds; i++) await click(buy);
      check(window.ribbons === count + 1, 'replay celebration');
    }
  }
  window.testAuth = { user: null };
  for (const Game of [CricketGrid, CareerPath, HigherOrLower, OddOneOut]) {
    width = 390;
    await act(async () => root.render(<MemoryRouter><Game /></MemoryRouter>));
    if (find('dialog')) await click('dialog button:last-child');
    const before = window.adsbygoogle.length;
    for (width of [390, 768, 390]) {
      await act(async () => window.dispatchEvent(new Event('resize')));
      for (const [host, notify] of observers) {
        if (!host.closest('[data-stat-banner]')) continue;
        host.scrollIntoView({ block: 'center' });
        notify([{ isIntersecting: true, intersectionRatio: 1 }]);
      }
      check(window.adsbygoogle.length === before + 1, Game.name + ' duplicate bottom banner');
      check(find('[data-stat-banner] ins')?.dataset.adSlot === '8939145929', Game.name + ' changed loaded slot');
    }
  }
  await act(async () => root.unmount());
}
run().then(() => { document.body.textContent = 'PASS'; }, error => { document.body.textContent = error.stack; });
