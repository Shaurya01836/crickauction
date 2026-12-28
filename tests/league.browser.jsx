import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import Leaderboards from '../src/features/mini-games/shared/pages/Leaderboards.jsx';
import Odd from '../src/features/mini-games/odd-one-out/pages/OddOneOutPage.jsx';
import Higher from '../src/features/mini-games/higher-or-lower/pages/HigherOrLowerPage.jsx';
import Career from '../src/features/mini-games/career-path/pages/CareerPathPage.jsx';
import data from '../public/data/ipl-mini-games.json';

const wait = () => new Promise(resolve => setTimeout(resolve, 150));
const check = value => { if (!value) throw Error(document.body.textContent.slice(-260)); };
const text = s => document.body.textContent.includes(s);
const players = data.players.slice(0, 4);
let submissions = 0, recoveries = 0, comparisons = 0, starts = 0, checks = 0, logins = 0;
let profileReads = 0, invalidResponse = false;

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
    recoveries++;
    if (recoveries === 2) throw Error('Still offline');
    if (recoveries === 3) return Response.json({ ...odd, question: null, answer: players[1].id, streak: 1 });
    return Response.json({ ...odd, streak: 1, turn: 'recovered' });
  }
  const body = JSON.parse(options.body);
  if (url.includes('higher-or-lower')) {
    if (body.action === 'open' || body.action === 'start') return Response.json({ ...odd, question: {
      category: body.category,
      left: players[0].id, right: players[1].id, statKey: body.category, deadline: 10000,
    } });
    if (body.pick === 'lower') return Response.json({ ...odd, correct: true, turn: 'higher2', streak: 1,
      question: { left: players[1].id, right: players[2].id, category: 'r', statKey: 'r', deadline: 10900 } });
    check(body.pick === 'higher' && body.turn === 'higher2');
    return Response.json({ ...odd, question: null, answer: 'lower' });
  }
  if (url.includes('career-path')) {
    if (body.action === 'open') return Response.json({ ...odd, turn: 'saved', question: {
      guesses: [players[3].id, players[1].id], teams: ['MI', 'GT'], clues: [{ label: 'Role', value: 'Batter' }],
    } });
    if (body.action === 'start') return Response.json({ ...odd, turn: 'new', question: {
      guesses: [], teams: ['MI', 'RR'], clues: [{ label: 'Role', value: 'Batter' }],
    } });
    if (body.turn === 'new') return Response.json({ ...odd, turn: 'next', correct: true, streak: 1,
      question: { guesses: [], teams: ['DC', 'SRH'], clues: [{ label: 'Role', value: 'Spinner' }] } });
    check(body.turn === 'saved' && body.pick);
    return Response.json({ ...odd, question: null, answer: players[2].id });
  }
  if (body.action === 'start' || body.action === 'open') {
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
  if (!target || target.disabled) throw Error(label + ' missing ' + document.body.textContent.slice(-220));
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
  check(!text('Play ranked') && !text('Create profile'));
  async function show(page) {
    root.render(<MemoryRouter>{page}</MemoryRouter>);
    await wait();
  }
  async function pickOdd() {
    const target = [...document.querySelectorAll('button')].find(b => b.textContent.includes(players[0].name));
    check(target && !target.disabled);
    target.click();
    await wait();
  }
  window.testAuth = { user: { isAnonymous: true }, loginWithGoogle: async () => { logins++; throw Error('cancel'); } };
  await show(<Odd />);
  check(text('Playing as a guest?') && !text('Who Never Played') && !starts);
  await click('Sign in with Google');
  check(logins === 1 && text('Try again or play as a guest.'));
  await click('Play as guest');
  check(text('Who Never Played') && starts === 0);
  window.testAuth = undefined;
  await show(<Odd />);
  check(text('Who Never Played') && !text('Start run') && !text('Ranked') && starts === 1);
  await pickOdd();
  check(submissions === 1 && text('Wrong!') && text(players[1].name) && text('Best: 7') && text('Download'));
  await click('Restart');
  await pickOdd();
  check(submissions === 2 && recoveries === 1 && text('Who Never Played'));
  await pickOdd();
  check(submissions === 3 && recoveries === 2 && text('Try again'));
  await click('Try again');
  check(submissions === 3 && recoveries === 3 && text('Wrong!'));
  await click('Restart');
  await wait();
  check(text('1s') && !text('2s'));
  await new Promise(resolve => setTimeout(resolve, 1050));
  check(text("Time's up!") && submissions === 3 && recoveries === 3);
  await show(<Higher />);
  check(text('Higher Sixes'));
  await click('Runs');
  await click('Lower Runs');
  check(text('Correct!') && !text('Higher Runs'));
  await new Promise(resolve => setTimeout(resolve, 900));
  check(text('Higher Runs') && text('10s'));
  await click('Higher Runs');
  check(text('Wrong! Game Over.') && text('Download'));
  await show(<Career />);
  check(text('Tries: 2/3') && text('Skip / New'));
  await click('Guess Player');
  document.querySelector('[role="dialog"] li button:not(:disabled)').click();
  await wait();
  check(text('Out of tries!') && text(players[2].name));
  await click('Next Player');
  await click('Guess Player');
  document.querySelector('[role="dialog"] li button:not(:disabled)').click();
  await wait();
  check(text('Correct!') && !text('Spinner'));
  await click('Next Player');
  check(text('Spinner') && text('Tries: 0/3'));
  await show(<Leaderboards />);
  await click('Friends');
  await click('Compare');
  check(text('You 2') && text('1 Them'));
  await click('Refresh');
  await click('Compare');
  check(text('You 3') && comparisons === 2);
  root.unmount();
}
run().then(() => { document.body.textContent = 'PASS'; }, e => { document.body.textContent = e.stack; });
