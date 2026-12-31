import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import StatGameBottomAd from '../src/features/mini-games/shared/components/StatGameBottomAd.jsx';
import { AD_SLOTS } from '../src/lib/adSlots.js';
import { AuctionRoomAd, AuctionSummaryInFeedAd, AuctionSidebarActivityAd, AuctionTeamsInFeedAd, LandingFeedAd } from '../src/components/AdSlot.jsx';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const check = (ok, message) => { if (!ok) throw Error(message); };

async function run() {
  document.head.append(Object.assign(document.createElement('script'), { type: 'application/json', src: 'adsbygoogle.js' }));
  document.head.append(Object.assign(document.createElement('style'), { textContent: 'main, section { width: 300px } main {height: 140px} main div, section div {min-height:50px} main span { display: none }' }));
  window.adsbygoogle = [];
  const slots = [];
  window.IntersectionObserver = class {
    constructor(callback) { this.callback = callback; }
    observe(host) { this.closed = false; slots.push(this); this.host = host; }
    disconnect() { this.closed = true; }
    show(ratio) { if (!this.closed) this.callback([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]); }
  };
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  root.render(<StrictMode><div className="auction-room-shell">
    <main><AuctionRoomAd /></main>
    <section><AuctionSummaryInFeedAd /></section>
  </div></StrictMode>);
  await wait(750);
  check(!window.adsbygoogle.length && !document.querySelector('ins'), 'timer or resize bypassed visibility');
  const arena = slots.find(slot => !slot.closed && slot.host.closest('main'));
  const summary = slots.find(slot => !slot.closed && !slot.host.closest('main'));
  arena.show(0.25);
  check(!window.adsbygoogle.length, 'partial slot requested');
  Object.defineProperty(document, 'hidden', { configurable: true, value: true });
  arena.show(1);
  check(!window.adsbygoogle.length, 'background tab requested');
  delete document.hidden;
  document.dispatchEvent(new Event('visibilitychange'));
  check(!window.adsbygoogle.length, 'stale visibility after tab restore');
  const panel = document.querySelector('main');
  panel.style.height = '43px';
  arena.show(0.86);
  check(!window.adsbygoogle.length, 'arena requested with only 43px available');
  panel.style.height = '50px';
  arena.show(1);
  check(document.querySelector('main ins')?.style.height === '50px', 'short arena size');
  check(!document.querySelector('main ins').dataset.adFormat, 'short arena auto format');
  check(document.querySelector('main ins').dataset.adSlot === '6494103537', 'arena slot');
  check(window.adsbygoogle.length === 1 && !document.querySelector('section ins'), 'wrong ad requested');
  arena.show(1);
  summary.show(1);
  check(document.querySelector('section ins')?.dataset.adSlot === '6078587405', 'first summary slot');
  check(window.adsbygoogle.length === 2 && document.querySelector('section ins'), 'expected one request per slot');
  document.querySelector('section ins').dataset.adStatus = 'unfilled';
  await wait(100);
  check(!document.querySelector('section ins'), 'unfilled ad retained');
  let wide = false;
  window.matchMedia = () => ({ matches: wide });
  root.render(<StrictMode><StatGameBottomAd /></StrictMode>);
  await wait(100);
  const banner = slots.at(-1);
  let space = 49;
  const bottom = window.visualViewport.height;
  banner.host.getBoundingClientRect = () => new DOMRect(0, bottom - space, 320, 50);
  banner.show(0.98);
  check(!document.querySelector('aside ins'), 'requested before 50px fit');
  space = 50;
  banner.show(1);
  const ins = document.querySelector('aside ins');
  check(ins?.style.width === '100%' && ins.getBoundingClientRect().height === 50, 'short mobile banner size');
  check(!ins.dataset.adFormat && !ins.dataset.fullWidthResponsive, 'auto sizing on short mobile');
  wide = true;
  window.dispatchEvent(new Event('resize'));
  root.render(<StrictMode><StatGameBottomAd /></StrictMode>);
  await wait(100);
  check(document.querySelector('aside ins') === ins, 'banner recreated on resize');
  check(ins.dataset.adSlot === '8939145929', 'loaded mobile ad reassigned');
  root.render(<AuctionRoomAd slot="old" />);
  await wait(100);
  const old = slots.at(-1);
  root.render(<AuctionRoomAd slot="new" />);
  await wait(100);
  old.callback([{ isIntersecting: true, intersectionRatio: 1 }]);
  check(window.adsbygoogle.length === 3, 'stale route requested');
  slots.at(-1).show(1);
  check(window.adsbygoogle.length === 4 && document.querySelector('ins')?.dataset.adSlot === 'new', 'replacement slot');
  root.render(<>
    <AuctionSidebarActivityAd />
    <AuctionTeamsInFeedAd />
    <AuctionSummaryInFeedAd slot={AD_SLOTS.summaryTeam3} />
    <LandingFeedAd />
  </>);
  await wait(100);
  for (const slot of slots.slice(-4)) {
    slot.host.scrollIntoView({ block: 'center' });
    slot.show(1);
  }
  const ids = [...document.querySelectorAll('ins')].map(el => el.dataset.adSlot);
  check(ids.join() === '4526423858,1476385035,6078587405,2911895830', 'shared placement IDs');
  check(document.querySelectorAll('script[src*="adsbygoogle.js"]').length === 1, 'duplicate script');
  wide = false;
  for (const [remaining, height] of [[109, '50px'], [110, '100px'], [269, '100px'], [270, '']]) {
    root.render(<StatGameBottomAd key={remaining} />);
    await wait(100);
    const current = slots.at(-1);
    current.host.getBoundingClientRect = () => new DOMRect(0, bottom - remaining, 320, 50);
    current.show(1);
    const ad = document.querySelector('aside ins');
    check(ad?.style.height === height, 'wrong size at ' + remaining);
    check(ad.dataset.adFormat === (height ? undefined : 'auto'), 'wrong format at ' + remaining);
  }
  root.render(<main style={{ paddingBottom: 20 }}><StatGameBottomAd /></main>);
  await wait(100);
  const grid = slots.at(-1);
  grid.host.getBoundingClientRect = () => new DOMRect(0, bottom - 279, 320, 50);
  grid.show(1);
  check(document.querySelector('main ins')?.style.height === '100px', 'grid bottom padding ignored');
  let attempts = 0;
  window.adsbygoogle = { push() { attempts++; throw Error('simulated failure'); } };
  root.render(<section id="feed"><LandingFeedAd /></section>);
  await wait(100);
  const failed = slots.at(-1);
  failed.host.scrollIntoView();
  failed.show(1);
  await wait(100);
  failed.callback([{ isIntersecting: true, intersectionRatio: 1 }]);
  check(attempts === 1 && !failed.host.isConnected, 'failed placement retained or retried');
  check(!document.querySelector('#feed').childElementCount, 'empty landing panel or divider retained');
  window.adsbygoogle.push = () => {
    document.querySelector('ins').dataset.adsbygoogleStatus = 'done';
    throw Error('already processed');
  };
  root.render(<AuctionSummaryInFeedAd slot="processed" />);
  await wait(100);
  slots.at(-1).show(1);
  await wait(100);
  check(document.querySelector('ins')?.dataset.adsbygoogleStatus === 'done', 'processed ad removed');
  const script = document.querySelector('script[src*="adsbygoogle.js"]');
  window.adsbygoogle = [];
  root.render(<LandingFeedAd />);
  await wait(100);
  script.dataset.failed = 'true';
  slots.at(-1).show(1);
  await wait(100);
  check(!window.adsbygoogle.length && !document.querySelector('ins'), 'script failed before visibility');
  root.render(<section id="early"><LandingFeedAd /><AuctionRoomAd /></section>);
  await wait(100);
  check(!document.querySelector('#early').childElementCount, 'script failed before React mounted');
  root.unmount();
}

run().then(() => { document.body.textContent = 'PASS'; }, e => { document.body.textContent = e.stack; });
