import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import Leaderboards from '../src/features/mini-games/shared/pages/Leaderboards.jsx';
import data from '../public/data/ipl-mini-games.json';

const wait = () => new Promise(resolve => setTimeout(resolve, 150));
const check = value => { if (!value) throw Error(document.body.textContent.slice(-260)); };
const text = s => document.body.textContent.includes(s);
const players = data.players.slice(0, 4);
let submissions = 0, recoveries = 0, comparisons = 0, starts = 0, checks = 0, confirmations = 0;
let profileReads = 0, invalidResponse = false;
window.confirm = () => { confirmations++; return false; };
const odd = { turn: 'abc', runId: 'abc', receivedAt: 0, now: 0, streak: 0, best: 7,
  question: { team: 'MI', options: players.map(p => p.id), deadline: 10000 } };
window.fetch = async (url, options) => {
  if (url === '/data/ipl-mini-games.json') return Response.json(data);
  if (url.includes('/top?')) {
    checks++;
    if (invalidResponse) return new Response('<html>Unavailable</html>');
    return Response.json([{ name: 'Champion', best: 42 }]);
  }
  if (options.headers.Authorization !== 'Bearer test') throw Error('Missing authentication');
  if (url.endsWith('/me')) {
    profileReads++;
    if (invalidResponse) return new Response('<html>Unavailable</html>');
    return Response.json({
      name: 'Captain', code: 'A12345678900', scores: { 'odd-one-out': profileReads === 1 ? 6 : 7 },
      active: { 'career-path': 'saved' },
      friends: [{ code: 'B12345678900', accepted: 1, name: 'Rival', scores: { 'odd-one-out': 5 } }],
    });
  }
  if (url.includes('/rivalry?')) return Response.json({ wins: ++comparisons + 1, losses: 1 });
  if (!options.body) {
    if (url.includes('career-path')) return Response.json({ ...odd, turn: 'saved', question: {
      guesses: [], teams: ['MI', 'GT'], clues: [{ label: 'Role', value: 'Batter' }],
    } });
    recoveries++;
    if (recoveries === 2) throw Error('Still offline');
    if (recoveries === 3) return Response.json({ ...odd, question: null, answer: players[1].id, streak: 1 });
    return Response.json({ ...odd, streak: 1, turn: 'recovered' });
  }
  const body = JSON.parse(options.body);
  if (url.includes('higher-or-lower')) {
    if (body.action === 'start') return Response.json({ ...odd, question: {
      left: players[0].id, right: players[1].id, statKey: 'r', deadline: 10000,
    } });
    check(body.pick === 'higher');
    return Response.json({ ...odd, question: null, answer: 'lower' });
  }
  if (url.includes('career-path')) {
    check(body.turn === 'saved' && body.pick);
    return Response.json({ ...odd, question: null, answer: players[2].id });
  }
  if (body.action === 'start') {
    if (++starts !== 3) return Response.json(odd);
    await wait();
    return Response.json({ ...odd, question: { ...odd.question, deadline: 1100 } });
  }
  if (body.turn === 'abc' && body.pick === null) {
    return Response.json({ ...odd, question: null, answer: players[1].id, timedOut: true });
  }
  if (body.turn === 'recovered' && body.pick === players[0].id) {
    submissions++;
    throw Error('Lost final reply');
  }
  if (body.turn !== 'abc' || body.pick !== players[0].id) throw Error('Wrong turn');
  submissions++;
  if (submissions === 2) throw Error('Lost confirmation');
  return Response.json({ ...odd, question: null, answer: players[1].id });
};

async function click(label) {
  const target = [...document.querySelectorAll('a,button')].find(e => e.textContent.trim() === label);
  check(target && !target.disabled);
  target.click();
  await wait();
}

async function run() {
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  root.render(<MemoryRouter initialEntries={['/mini-games/leaderboards']}><Leaderboards /></MemoryRouter>);
  await wait();
  check(text('Champion') && text('Last checked') && checks === 1);
  check(text('6Best streak'));
  await click('Refresh');
  check(checks === 2 && text('Champion') && profileReads === 2 && text('7Best streak'));
  invalidResponse = true;
  await click('Refresh');
  check(text('Could not load your ranked profile') && text('Rankings unavailable') && text('7Best streak'));
  invalidResponse = false;
  await click('Refresh');
  await click('Refresh');
  check(text('Champion') && !text('Could not load your ranked profile'));
  await click('Friends only');
  check(text('Rival') && !text('Champion'));
  await click('Play ranked');
  await click('Start run');
  check(text('Who never played'));
  await click(players[0].name);
  check(submissions === 1 && text('Incorrect'));
  const result = document.querySelector('[aria-label="Ranked result"]');
  check(result?.textContent.includes(players[1].name));
  check([...result.querySelectorAll('dd')].map(el => el.textContent).join() === '0,7');
  await click('Play again');
  check(text('Who never played'));
  await click(players[0].name);
  check(submissions === 2 && recoveries === 1 && text('Streak 1'));
  await click(players[0].name);
  check(submissions === 3 && recoveries === 2 && text('Check saved run'));
  await click('Check saved run');
  check(submissions === 3 && recoveries === 3 && text('Incorrect'));
  await click('Back to scores');
  await click('Play ranked');
  await click('Start run');
  await wait();
  check(text('1s') && !text('2s'));
  await new Promise(resolve => setTimeout(resolve, 1050));
  check(text('Time out') && submissions === 3 && recoveries === 3);
  await click('Back to scores');
  await click('Higher or Lower');
  check(text('Mixed stats'));
  await click('Play ranked');
  await click('Start run');
  await click('Higher Runs');
  check(text('Correct answerLower') && text('Incorrect') && text('Personal best'));
  await click('Back to scores');
  await click('Career Path');
  check(text('Three guesses'));
  await click('Play ranked');
  await click('Start new game');
  check(confirmations === 1 && text('Resume game'));
  await click('Resume game');
  await click('Guess player');
  document.querySelector('[role="dialog"] li button').click();
  await wait();
  check(text('Incorrect') && text(players[2].name));
  await click('Back to scores');
  await click('Friends');
  await click('Compare');
  check(text('You 2') && text('1 Them'));
  await click('Refresh');
  await click('Compare');
  check(text('You 3') && comparisons === 2);
  root.unmount();
}
run().then(() => { document.body.textContent = 'PASS'; }, e => { document.body.textContent = e.stack; });
