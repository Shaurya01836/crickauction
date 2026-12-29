// Set STAT_GAME_BROWSER to a Chrome or Edge executable to run this local check.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const browser = process.env.STAT_GAME_BROWSER;
test('Manual ads wait for visible space and request once per slot', { skip: !browser },
  () => runBrowser('tests/adVisibility.browser.jsx'));
test('Mini-game league in a browser: ranked turns, tabs, friends and rivalries', { skip: !browser },
  () => runBrowser('tests/league.browser.jsx'));
test('Stat games in a browser: deadlines, locked picks, ads and replay', { skip: !browser },
  () => runBrowser('tests/statGames.browser.jsx'));
test('Auction bidding in a browser: price races, delayed replies, expiry and recovery', { skip: !browser },
  () => runBrowser('tests/auctionBids.browser.jsx'));

async function runBrowser(entry) {
  const { build } = await import('esbuild');
  const bundle = await build({
    entryPoints: [entry], bundle: true, write: false, jsx: 'automatic',
    define: entry === 'tests/auctionBids.browser.jsx'
      ? { 'import.meta.env': '{"VITE_DIRECTORY_API_URL":"https://example.test"}', 'process.env.NODE_ENV': '"production"' }
      : { 'import.meta.env': '{}' },
    plugins: [{ name: 'local-only', setup(b) {
      b.onLoad({ filter: /AuthContext\.jsx$/ }, () => ({ contents: 'const user={uid:"a"}; export const useAuth = () => window.testAuth || ({user})' }));
      b.onLoad({ filter: /lib[/\\]firebase\.js$/ }, () => ({ contents: 'export const auth = {authStateReady:async()=>{},currentUser:{uid:"a",getIdToken:async()=>"test"}}' }));
      b.onLoad({ filter: /ConnectionAlertContext\.jsx$/ }, () => ({ contents: 'const alerts={reportConnectionTrouble(){},clearConnectionAlert(){}}; export const useConnectionAlert=()=>alerts' }));
      b.onLoad({ filter: /soundEffects\.js$/ }, () => ({ contents: `
        export const triggerWinConfetti=()=>{}, playCorrectSound=()=>{}, playWrongSound=()=>{};
        export const playIntenseTickSound=()=>window.ticks++, triggerRibbonCelebration=()=>window.ribbons++;
        export const getGameAudioContext=()=>{}, playClickSound=()=>window.clicks++, playDefeatSound=()=>{}, playVictoryFanfare=()=>{};
      ` }));
    }}],
  });
  const dir = mkdtempSync(join(tmpdir(), 'stat-games-'));
  try {
    const file = join(dir, 'check.html');
    writeFileSync(join(dir, 'check.js'), bundle.outputFiles[0].contents);
    writeFileSync(file, '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\'; style-src \'unsafe-inline\'"><body><script src="check.js"></script>');
    const html = execFileSync(browser, ['--headless=new', '--disable-gpu', '--no-first-run',
      '--user-data-dir=' + dir, entry === 'tests/league.browser.jsx' ? '--virtual-time-budget=15000' : '--virtual-time-budget=8000', '--dump-dom', pathToFileURL(file).href],
      { encoding: 'utf8', timeout: 60000, windowsHide: true });
    assert.match(html, /<body>PASS<\/body>/, html.slice(-500));
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}
