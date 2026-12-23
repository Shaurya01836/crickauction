// Set STAT_GAME_BROWSER to a Chrome or Edge executable to run this local check.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const browser = process.env.STAT_GAME_BROWSER;
test('Stat games in a browser: deadlines, locked picks, ads and replay', { skip: !browser }, async () => {
  const { build } = await import('esbuild');
  const bundle = await build({
    entryPoints: ['tests/statGames.browser.jsx'], bundle: true, write: false, jsx: 'automatic',
    define: { 'import.meta.env': '{}' },
    plugins: [{ name: 'local-only', setup(b) {
      b.onLoad({ filter: /AuthContext\.jsx$/ }, () => ({ contents: 'export const useAuth = () => ({user:{uid:"a"}})' }));
      b.onLoad({ filter: /lib[/\\]firebase\.js$/ }, () => ({ contents: 'export const auth = {currentUser:{uid:"a",getIdToken:async()=>"test"}}' }));
      b.onLoad({ filter: /soundEffects\.js$/ }, () => ({ contents: `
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
      '--user-data-dir=' + dir, '--virtual-time-budget=8000', '--dump-dom', pathToFileURL(file).href],
      { encoding: 'utf8', timeout: 30000, windowsHide: true });
    assert.match(html, /<body>PASS<\/body>/, html.slice(-500));
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
});
