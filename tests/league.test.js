import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { generateKeyPairSync, sign } from 'node:crypto';
import worker from '../cloudflare/worker.js';
import dataset from '../public/data/ipl-mini-games.json' with { type: 'json' };
import { getCareerPathPool, pickCareerPathTarget } from '../src/features/mini-games/career-path/engine/careerPathEngine.js';
import { createNextQuestion, evaluateComparison } from '../src/features/mini-games/higher-or-lower/engine/comparisonEngine.js';
import { createOddOneOutQuestion } from '../src/features/mini-games/odd-one-out/engine/oddOneOutEngine.js';
import { createStatDuelQuestion } from '../src/features/mini-games/stat-duel/statDuel.js';
import { createSeededRng } from '../src/features/mini-games/shared/utils/seededRandom.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
function token(sub, name, picture) {
  const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const data = encode({ kid: 'league', alg: 'RS256' }) + '.' + encode({
    sub, name, ...(picture && { picture }), aud: 'league', iss: 'https://securetoken.google.com/league', exp: now + 600, iat: now,
    firebase: { sign_in_provider: sub === 'guest' ? 'anonymous' : 'google.com' }, email_verified: true,
  });
  return data + '.' + sign('sha256', Buffer.from(data), privateKey).toString('base64url');
}

function setup(t) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec(readFileSync('cloudflare/schema.sql', 'utf8'));
  const migration = readFileSync('cloudflare/migrations/0002_mini_league.sql', 'utf8');
  sql.exec(migration);
  sql.exec(migration);
  sql.exec(readFileSync('cloudflare/migrations/0003_league_photo.sql', 'utf8'));
  sql.exec(readFileSync('cloudflare/migrations/0004_league_invites.sql', 'utf8'));
  sql.exec(readFileSync('cloudflare/migrations/0005_stat_duel_league.sql', 'utf8'));
  const DB = { prepare(query) {
    const stmt = sql.prepare(query);
    return { bind(...params) {
      const args = query.includes('?1') ? [Object.fromEntries(params.map((x, i) => [i + 1, x]))] : params;
      return { first: () => stmt.get(...args), run: () => ({ meta: stmt.run(...args) }), all: () => ({ results: stmt.all(...args) }) };
    } };
  } };
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'league' }],
  }));
  async function call(uid, path, data, expected = 200, ctx, name, picture) {
    const body = JSON.stringify(data);
    const response = await worker.fetch(new Request('https://example.org/api/league/' + path, {
      method: body ? 'POST' : 'GET', body, headers: { Origin: 'https://crickauction.in',
        ...(uid && { Authorization: 'Bearer ' + token(uid, name, picture) }), ...(body && { 'Content-Length': String(Buffer.byteLength(body)) }) },
    }), { DB, FIREBASE_PROJECT_ID: 'league' }, ctx);
    const value = await response.json();
    if (expected === null) return response.status;
    assert.equal(response.status, expected, JSON.stringify(value));
    return value;
  }
  async function join(uid) {
    await call(uid, 'join', { name: 'Player ' + uid });
    return (await call(uid, 'me')).code;
  }
  return { call, join, sql };
}

test('league requires verified Google accounts and only publishes nicknames and earned streaks', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const { call, join, sql } = setup(t);
  await call(null, 'me', undefined, 401);
  await call('guest', 'join', { name: 'Guest' }, 403);
  await call('a', 'join', { name: ' ' }, 400);
  await call('a', 'play?game=career-path', { action: 'start' }, 403);
  const code = await join('a');
  assert.equal(await join('a'), code);
  await call('a', 'play?game=blind-ranking', { action: 'start' }, 400);
  for (const game of ['odd-one-out', 'higher-or-lower', 'career-path']) {
    const path = 'play?game=' + game;
    const start = await call('a', path, { action: 'start', best: 999 });
    assert.equal(start.best, 0);
    assert.equal(start.question.answer, undefined);
    assert.equal(start.question.recent, undefined);
    const state = JSON.parse(sql.prepare('SELECT state FROM league_runs WHERE game=?').get(game).state);
    const answer = { action: 'answer', pick: state.answer, turn: start.turn, streak: 999 };
    now += 1000;
    await call('a', path, { ...answer, pick: 'invalid' }, 400);
    const next = await call('a', path, answer);
    assert.equal(next.streak, 1);
    assert.notEqual(next.turn, start.turn);
    await call('a', path, answer, 409);
    assert.deepEqual(await call(null, 'top?game=' + game), [{ name: 'Player a', photo: null, best: 1 }]);
    await call('a', path, { action: 'start' }, 409);
    await call('a', path, { action: 'start', replace: start.turn }, 409);
    assert.equal((await call('a', 'me')).active[game], next.turn);
    assert.equal((await call('a', path)).streak, 1);
    const restart = await call('a', path, { action: 'start', replace: next.turn });
    assert.equal(restart.best, 1);
    assert.equal(restart.streak, 0);
    await call('a', path, { ...answer, turn: next.turn }, 409);
  }
  assert.equal(sql.prepare('SELECT count(*) n FROM league_runs').get().n, 3);
  assert.equal(sql.prepare('SELECT count(*) n FROM auctions').get().n, 0);
});

test('automatic play uses the verified display name and keeps one account, code, friends and best', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const { call, join, sql } = setup(t);
  const path = 'play?game=higher-or-lower';
  const open = { action: 'open', category: 'f6', name: 'Untrusted' };
  const request = (url, data, name = 'Captain') => call('auto', url, data, 200, undefined, name);
  await call('guest', path, open, 403);
  await request('me', { action: 'sync' });
  assert.equal(await request('me'), null);
  const [one, two] = await Promise.all([request(path, open), request(path, open)]);
  assert.equal(one.turn, two.turn);
  assert.equal(one.question.statKey, 'f6');
  const profile = await request('me');
  assert.equal(profile.name, 'Captain');
  assert.match(profile.code, /^[A-F0-9]{12}$/);
  const friend = await join('friend');
  await request('friends', { action: 'request', code: friend });
  await call('friend', 'friends', { action: 'accept', code: profile.code });
  const pick = JSON.parse(sql.prepare('SELECT state FROM league_runs').get().state).answer;
  now += 1000;
  const next = await request(path, { action: 'answer', turn: one.turn, pick, reveal: true });
  assert.equal(next.question.statKey, 'f6');
  assert.equal(next.question.deadline - now, 10700);
  assert.equal((await request(path, { ...open, replace: next.turn })).turn, next.turn);
  await request('me', { action: 'sync' }, 'New Captain');
  const updated = await request('me');
  assert.equal(updated.name, 'New Captain');
  assert.equal(updated.code, profile.code);
  assert.equal(updated.friends[0].code, friend);
  assert.equal(updated.scores['higher-or-lower'], 1);
  assert.equal((await call('friend', 'me')).friends[0].name, 'New Captain');
  const change = { action: 'start', replace: next.turn, category: 'w' };
  await call('auto', path, { ...change, category: 'invalid' }, 400);
  const switched = await request(path, change);
  assert.equal(switched.question.statKey, 'w');
  assert.equal(switched.best, 1);
  assert.equal(switched.streak, 0);
  await call('auto', path, change, 409);
});

test('friends can be opened before playing and existing profiles keep their code', async t => {
  const { join, call } = setup(t);
  const code = await join('old');
  const first = await call('new', 'me', { action: 'friends' }, 200, undefined, 'Rookie');
  assert.equal(first.name, 'Rookie');
  await call('old', 'play?game=career-path', { action: 'open' }, 200, undefined, 'Current');
  const member = await call('old', 'me');
  assert.equal(member.code, code);
  assert.equal(member.name, 'Current');
});

test('concurrent picks consume one turn and a later loss preserves the best', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const { call, join, sql } = setup(t);
  await join('a');
  const path = 'play?game=higher-or-lower';
  await call('a', path, { action: 'start' });
  const row = () => sql.prepare('SELECT * FROM league_runs').get();
  for (let i = 1; i <= 3; i++) {
    const { state, turn } = row();
    const pick = JSON.parse(state).answer;
    const submit = () => call('a', path, { action: 'answer', turn, pick }, null);
    assert.deepEqual((await Promise.all([submit(), submit()])).sort(), [200, 409]);
    assert.equal(row().streak, i);
  }
  now += 10000;
  await call('a', path, { action: 'answer', turn: row().turn, pick: null });
  assert.equal(row().best, 3);
  const finished = await call('a', path);
  assert.equal(finished.question, null);
  assert.equal(finished.timedOut, true);
  await call('a', path, { action: 'answer', turn: finished.turn, pick: 'higher' }, 409);
});

test('early client timeout cannot consume the turn or extend its deadline', async t => {
  const { call, join, sql } = setup(t);
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  await join('early');
  const path = 'play?game=odd-one-out';
  const first = await call('early', path, { action: 'start' });
  const changes = () => sql.prepare('SELECT total_changes() n').get().n;
  const before = changes();
  now += 7100;
  const check = await call('early', path, { action: 'answer', turn: first.turn, pick: null });
  assert.equal(check.turn, first.turn);
  assert.equal(check.question.deadline - check.now, 2900);
  assert.equal(changes(), before);
  now += 2000;
  const pick = JSON.parse(sql.prepare('SELECT state FROM league_runs').get().state).answer;
  const next = await call('early', path, { action: 'answer', turn: first.turn, pick });
  assert.equal(next.streak, 1);
  now += 10000;
  assert.equal((await call('early', 'me')).active['odd-one-out'], undefined);
  assert.equal((await call('early', path, { action: 'start' })).best, 1);
});

test('shared IP allows separate manager budgets and limits a single manager', async t => {
  const { call } = setup(t);
  for (let i = 0; i < 200; i++) await call('shared' + i % 10, 'me');
  for (let i = 0; i < 160; i++) await call('shared0', 'me');
  await call('shared0', 'me', undefined, 429);
  await call('shared1', 'me');
});

test('active recovery is private, read-only and never reveals the next answer or restarts the timer', async t => {
  const { call, join, sql } = setup(t);
  await join('a');
  await join('b');
  const path = 'play?game=odd-one-out';
  const first = await call('a', path, { action: 'start' });
  await call(null, path, undefined, 401);
  await call('b', path, undefined, 404);
  const state = () => JSON.parse(sql.prepare('SELECT state FROM league_runs').get().state);
  const changes = () => sql.prepare('SELECT total_changes() n').get().n;
  const next = await call('a', path, { action: 'answer', turn: first.turn, pick: state().answer });
  const before = changes();
  const saved = await call('a', path);
  assert.equal(changes(), before);
  assert.equal(saved.turn, next.turn);
  assert.equal(saved.runId, first.runId);
  assert.equal(saved.streak, 1);
  assert.deepEqual(saved.question, next.question);
  assert.equal(saved.question.answer, undefined);
  assert.equal(saved.question.rapid, undefined);
  const answer = state().answer;
  sql.prepare('UPDATE league_runs SET state=?').run(JSON.stringify({ ...state(), deadline: Date.now() - 1 }));
  const expired = await call('a', path);
  assert.equal(expired.question, null);
  assert.equal(expired.timedOut, true);
  assert.equal(expired.answer, answer);
  assert.equal(expired.streak, 1);
  assert.equal(expired.best, 1);
  assert.equal(sql.prepare('SELECT best FROM league_runs').get().best, 1);
  assert.equal((await call('a', path, { action: 'start' })).best, 1);
});

test('opening the profile confirms an expired quick streak once without restarting play', async t => {
  const { call, join, sql } = setup(t);
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  await join('quick');
  const path = 'play?game=higher-or-lower';
  const first = await call('quick', path, { action: 'start' });
  const pick = JSON.parse(sql.prepare('SELECT state FROM league_runs').get().state).answer;
  now += 230;
  const next = await call('quick', path, { action: 'answer', turn: first.turn, pick });
  const changes = () => sql.prepare('SELECT total_changes() n').get().n;
  const before = changes();
  assert.deepEqual((await call('quick', 'me')).scores, {});
  assert.equal(changes(), before);
  now = next.question.deadline;
  const profile = await call('quick', 'me');
  assert.deepEqual(profile.active, {});
  assert.equal(profile.scores['higher-or-lower'], 1);
  assert.equal((await call('quick', path)).best, 1);
  assert.deepEqual(await call(null, 'top?game=higher-or-lower'), [{ name: 'Player quick', photo: null, best: 1 }]);
  await call('quick', 'me');
  assert.equal(changes(), before + 1);
});

test('six consecutive implausibly fast answers stop scoring, while a normal pause resets the check', async t => {
  const { call, join, sql } = setup(t);
  await join('a');
  const warn = t.mock.method(console, 'warn', () => {});
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const path = 'play?game=higher-or-lower';
  let run = await call('a', path, { action: 'start' });
  for (let i = 1; i <= 10; i++) {
    now += i === 4 ? 1200 : 100;
    const pick = JSON.parse(sql.prepare('SELECT state FROM league_runs').get().state).answer;
    run = await call('a', path, { action: 'answer', turn: run.turn, pick });
    if (i < 10) assert.equal(run.streak, i);
  }
  assert.equal(run.flagged, true);
  assert.equal(run.best, 4);
  assert.equal((await call('a', 'me')).scores['higher-or-lower'], 4);
  assert.deepEqual(await call(null, 'top?game=higher-or-lower'), [{ name: 'Player a', photo: null, best: 4 }]);
  assert.equal(run.question, null);
  assert.equal(warn.mock.callCount(), 1);
  assert.equal((await call('a', path)).flagged, true);
  await call('a', path, { action: 'answer', turn: run.turn, pick: 'higher' }, 409);
});

test('a flagged first run never appears in global or friend scores, even before the sixth pick', async t => {
  const { call, join, sql } = setup(t);
  const a = await join('a');
  const b = await join('b');
  await call('a', 'friends', { action: 'request', code: b });
  await call('b', 'friends', { action: 'accept', code: a });
  t.mock.method(console, 'warn', () => {});
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const path = 'play?game=odd-one-out';
  let run = await call('a', path, { action: 'start' });
  for (let i = 0; i < 6; i++) {
    now += 150;
    const pick = JSON.parse(sql.prepare('SELECT state FROM league_runs').get().state).answer;
    run = await call('a', path, { action: 'answer', turn: run.turn, pick });
    assert.equal(run.best, 0);
    assert.deepEqual(await call(null, 'top?game=odd-one-out'), []);
    assert.deepEqual((await call('b', 'me')).friends[0].scores, {});
  }
  assert.equal(run.flagged, true);
});

test('top 20 cache is shared only within the same game and contains no private fields', async t => {
  const { call, sql } = setup(t);
  const cache = new Map();
  const previous = globalThis.caches;
  t.after(() => { if (previous) globalThis.caches = previous; else delete globalThis.caches; });
  globalThis.caches = { default: {
    put: async (key, value) => cache.set(key.url, value),
    match: async key => cache.get(key.url)?.clone(),
  } };
  const top = path => call(null, 'top?game=' + path, undefined, 200, { waitUntil() {} });
  for (let i = 1; i <= 60; i++) {
    sql.prepare('INSERT INTO league_members(code,uid,name) VALUES (?,?,?)').run('code' + i, 'uid' + i, 'Player ' + i);
    sql.prepare("INSERT INTO league_runs(code,game,turn,best) VALUES (?,'career-path','secret',?)").run('code' + i, i);
  }
  const list = await top('career-path');
  assert.equal(list.length, 20);
  assert.deepEqual(list[0], { name: 'Player 60', photo: null, best: 60 });
  sql.exec('DELETE FROM league_runs');
  assert.deepEqual(await top('career-path&extra=1'), list);
  assert.deepEqual(await top('odd-one-out'), []);
});

test('server enforces deadlines, binds turns to members and prevents repeated career guesses', async t => {
  const { call, join, sql } = setup(t);
  const code = await join('a');
  await join('b');
  const path = 'play?game=odd-one-out';
  const { turn } = await call('a', path, { action: 'start' });
  const state = JSON.parse(sql.prepare('SELECT state FROM league_runs').get().state);
  const body = { turn, action: 'answer', pick: state.answer };
  await call('b', path, body, 409);
  sql.prepare('UPDATE league_runs SET state=?').run(JSON.stringify({ ...state, deadline: Date.now() - 1 }));
  const late = await call('a', path, body);
  assert.equal(late.best, 0);
  assert.equal(late.timedOut, true);
  assert.equal(late.question, null);
  await call('a', path, { ...body, turn: late.turn }, 409);

  const career = 'play?game=career-path';
  let run = await call('a', career, { action: 'start' });
  const target = JSON.parse(sql.prepare("SELECT state FROM league_runs WHERE code=? AND game='career-path'").get(code).state).answer;
  const wrong = getCareerPathPool(dataset.players).filter(p => p.id !== target);
  for (let i = 0; i < 3; i++) {
    assert.equal(run.question.clues.length, i + 1);
    if (i) await call('a', career, { action: 'answer', turn: run.turn, pick: wrong[0].id }, 400);
    run = await call('a', career, { action: 'answer', turn: run.turn, pick: wrong[i].id });
  }
  assert.equal(run.question, null);
  assert.equal(run.answer, target);
});

test('only recipients can accept, friends alone can compare, removal revokes access', async t => {
  const { call, join, sql } = setup(t);
  const a = await join('a'), b = await join('b');
  await join('c');
  const change = (uid, action, code, status) => call(uid, 'friends', { action, code }, status);
  await change('a', 'request', a, 400);
  await change('a', 'request', b);
  await change('b', 'request', a, 409);
  await change('a', 'accept', b, 409);
  await change('c', 'remove', b, 409);
  const path = 'rivalry?code=' + b;
  await call('a', path, undefined, 403);
  assert.equal((await call('b', 'me')).friends[0].incoming, 1);
  await change('b', 'accept', a);
  assert.equal((await call('a', 'me')).friends[0].accepted, 1);
  await call('c', path, undefined, 403);
  const teams = [{ teamId: 'MI', squad: [] }, { teamId: 'GT', squad: [] }];
  sql.prepare("INSERT INTO auctions(id,status,settings,ai_analysis,created_at) VALUES ('PRIVATE','completed',?,?,1)")
    .run(JSON.stringify({ finalTeams: teams }), JSON.stringify({ winner: { teamId: 'GT' } }));
  sql.exec("INSERT INTO teams(id,auction_id,user_id,team_id,team_name,created_at) VALUES ('1','PRIVATE','a','MI','Mumbai',1),('2','PRIVATE','b','GT','Gujarat',1)");
  assert.deepEqual(await call('a', path), { wins: 0, losses: 1 });
  assert.deepEqual(await call('b', 'rivalry?code=' + a), { wins: 1, losses: 0 });
  for (let i = 2; i <= 101; i++) {
    sql.prepare("INSERT INTO auctions(id,status,created_at) VALUES (?,'completed',?)").run(String(i), i);
    sql.prepare("INSERT INTO teams(id,auction_id,user_id,team_id,team_name,created_at) VALUES (?,?,'a','MI','Mumbai',?)")
      .run('other' + i, String(i), i);
  }
  assert.deepEqual(await call('a', path), { wins: 0, losses: 0 });
  assert.deepEqual(await call('b', 'rivalry?code=' + a), { wins: 0, losses: 0 });
  await change('a', 'remove', b);
  await call('a', path, undefined, 403);
  assert.deepEqual((await call('b', 'me')).friends, []);
});

test('1v1 friend challenges enforce friendship, expire after 10 min and can be dismissed', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const { call, join } = setup(t);
  const a = await join('a');
  const b = await join('b');
  await join('c');
  const inviteBody = { action: 'send', code: b, game: 'stat-ladder', roomCode: 'AABBCCDDEE' };
  await call('a', 'invite', inviteBody, 403);
  await call('a', 'friends', { action: 'request', code: b });
  await call('b', 'friends', { action: 'accept', code: a });
  const sent = await call('a', 'invite', inviteBody);
  assert.ok(sent.id);
  const inbox = await call('b', 'invites');
  assert.equal(inbox.length, 1);
  assert.equal(inbox[0].id, sent.id);
  assert.equal(inbox[0].roomCode, 'AABBCCDDEE');
  assert.equal(inbox[0].game, 'stat-ladder');
  assert.deepEqual(await call('newuser', 'invites'), []);
  await call('c', 'invite', { action: 'dismiss', id: sent.id });
  assert.equal((await call('b', 'invites')).length, 1);
  await call('b', 'invite', { action: 'dismiss', id: sent.id });
  assert.equal((await call('b', 'invites')).length, 0);
  await call('a', 'invite', inviteBody);
  const replaced = await call('a', 'invite', { ...inviteBody, roomCode: '1122334455' });
  const deduped = await call('b', 'invites');
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].id, replaced.id);
  assert.equal(deduped[0].roomCode, '1122334455');
  now += 10 * 60_000 + 1;
  assert.equal((await call('b', 'invites')).length, 0);
});

test('Google profile photo syncs only trusted lh3.googleusercontent.com URLs', async t => {
  const { call } = setup(t);
  const good = 'https://lh3.googleusercontent.com/a/avatar-1';
  const bad = 'https://evil.example/tracker.png';
  const first = await call('pic', 'me', { action: 'friends' }, 200, undefined, 'Asha', bad);
  assert.equal(first.photo, null);
  const updated = await call('pic', 'me', { action: 'friends' }, 200, undefined, 'Asha', good);
  assert.equal(updated.photo, good);
  const kept = await call('pic', 'me', { action: 'friends' }, 200, undefined, 'Asha', bad);
  assert.equal(kept.photo, good);
});

test('reopening a zero-streak run starts a fresh turn instead of resuming an old countdown', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const { call, join } = setup(t);
  await join('a');
  const path = 'play?game=higher-or-lower';
  const first = await call('a', path, { action: 'open', category: 'f6' });
  assert.equal(first.streak, 0);
  // Leave for 5 seconds without answering, then reopen.
  now += 5000;
  const reopened = await call('a', path, { action: 'open', category: 'f6' });
  assert.ok(reopened.question);
  assert.notEqual(reopened.turn, first.turn);
  assert.equal(reopened.question.deadline, now + 10000);
});

test('hybrid replay verifies seeded streaks, ignores client scores, blocks duplicates and expiration', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const { call } = setup(t);

  // Higher or Lower valid replay across all 3 difficulty tiers (0-4, 5-11, 12+) + forged score ignored + duplicate rejected.
  const holSess = await call('r1', 'play?game=higher-or-lower', { action: 'session', category: 'r' });
  const holRng = createSeededRng(holSess.seed);
  const answers = [];
  let prev = null;
  let recent = [];
  for (let i = 0; i < 14; i++) {
    const q = createNextQuestion(dataset.players, prev, 'r', recent, holRng, i);
    answers.push(evaluateComparison(q.left, q.right, q.statKey, 'higher').correct ? 'higher' : 'lower');
    recent = i === 0 ? [q.left.id, q.right.id] : [...recent.slice(-14), q.right.id];
    prev = q.right;
  }
  const wrongQ = createNextQuestion(dataset.players, prev, 'r', recent, holRng, 14);
  answers.push(evaluateComparison(wrongQ.left, wrongQ.right, wrongQ.statKey, 'higher').correct ? 'lower' : 'higher');
  const saved = await call('r1', 'play?game=higher-or-lower', { action: 'replay', sessionId: holSess.sessionId, answers, score: 999 });
  assert.deepEqual(saved, { best: 14, verifiedStreak: 14, saved: true });
  await call('r1', 'play?game=higher-or-lower', { action: 'replay', sessionId: holSess.sessionId, answers }, 409);
  assert.equal((await call(null, 'top?game=higher-or-lower'))[0].best, 14);

  // Odd One Out valid replay.
  const oooSess = await call('r1', 'play?game=odd-one-out', { action: 'session' });
  const oooRng = createSeededRng(oooSess.seed);
  const q0 = createOddOneOutQuestion(dataset.players, [], oooRng, 0);
  const q1 = createOddOneOutQuestion(dataset.players, [q0.oddPlayerId], oooRng, 1);
  const oooRes = await call('r1', 'play?game=odd-one-out', { action: 'replay', sessionId: oooSess.sessionId, answers: [q0.oddPlayerId, q1.oddPlayerId] });
  assert.equal(oooRes.verifiedStreak, 2);

  // Career Path valid replay + early superstar tier check.
  const cpSess = await call('r1', 'play?game=career-path', { action: 'session' });
  const cpPool = getCareerPathPool(dataset.players);
  const t0 = pickCareerPathTarget(cpPool, [], `${cpSess.seed}:0`, 0);
  assert.ok((t0.m || 0) >= 100);
  const cpRes = await call('r1', 'play?game=career-path', { action: 'replay', sessionId: cpSess.sessionId, answers: [[t0.id]] });
  assert.equal(cpRes.verifiedStreak, 1);

  // Stat Duel endless replay verification + forged score/timer ignored + duplicate blocked.
  const sdSess = await call('r1', 'play?game=stat-duel', { action: 'session' });
  const sdRng = createSeededRng(sdSess.seed);
  const sdAnswers = [];
  let sdRecent = [];
  for (let i = 0; i < 3; i++) {
    const q = createStatDuelQuestion(dataset.players, sdRecent, sdRng, i);
    sdAnswers.push(q.answer);
    sdRecent = [...sdRecent.slice(-14), q.id];
  }
  const sdWrong = createStatDuelQuestion(dataset.players, sdRecent, sdRng, 3);
  sdAnswers.push(sdWrong.answer === 'over' ? 'under' : 'over');
  const sdSaved = await call('r1', 'play?game=stat-duel', { action: 'replay', sessionId: sdSess.sessionId, answers: sdAnswers, score: 999 });
  assert.deepEqual(sdSaved, { best: 3, verifiedStreak: 3, saved: true });
  await call('r1', 'play?game=stat-duel', { action: 'replay', sessionId: sdSess.sessionId, answers: sdAnswers }, 409);
  assert.equal((await call(null, 'top?game=stat-duel'))[0].best, 3);

  // Expired session rejected.
  const expSess = await call('r1', 'play?game=higher-or-lower', { action: 'session', category: 'r' });
  now += 31 * 60_000;
  await call('r1', 'play?game=higher-or-lower', { action: 'replay', sessionId: expSess.sessionId, answers: ['higher'] }, 409);
});

test('durable pending replay helpers persist, validate, deduplicate and classify terminal vs retryable errors', async t => {
  const store = new Map();
  const prevWindow = globalThis.window;
  t.after(() => {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  });
  globalThis.window = {
    localStorage: {
      getItem: k => store.has(k) ? store.get(k) : null,
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: k => { store.delete(k); },
    },
  };

  const {
    pendingReplayKey,
    readPendingReplay,
    writePendingReplay,
    clearPendingReplay,
    classifyReplayError,
    submitPendingReplay,
  } = await import('../src/features/mini-games/shared/utils/pendingReplay.js');

  const uid = 'u1';
  const gameId = 'higher-or-lower';
  const key = pendingReplayKey(uid, gameId);
  assert.equal(key, 'league-pending:u1:higher-or-lower');

  // Malformed record returns null.
  store.set(key, '{bad-json');
  assert.equal(readPendingReplay(uid, gameId), null);
  store.set(key, JSON.stringify({ v: 1, data: { sessionId: 's1', answers: [], streak: 1, expiresAt: Date.now() + 1000 } }));
  assert.equal(readPendingReplay(uid, gameId), null);

  // Valid record persists with schema version and clears only on matching sessionId.
  const expiresAt = Date.now() + 60_000;
  assert.equal(writePendingReplay(uid, gameId, { sessionId: 's1', answers: ['higher'], streak: 1, expiresAt }), true);
  assert.deepEqual(readPendingReplay(uid, gameId), { v: 1, sessionId: 's1', answers: ['higher'], streak: 1, expiresAt });
  assert.equal(clearPendingReplay(uid, gameId, 'other'), false);
  assert.ok(readPendingReplay(uid, gameId));

  // Error classification: never treat 409 as saved; keep retryable errors pending.
  assert.deepEqual(classifyReplayError({ status: 409, message: 'Session expired. Start a new run.' }), { terminal: true, status: 'expired' });
  assert.deepEqual(classifyReplayError({ status: 409, message: 'Session already submitted.' }), { terminal: true, status: 'conflict' });
  assert.deepEqual(classifyReplayError({ status: 400, message: 'Invalid replay data.' }), { terminal: true, status: 'invalid' });
  assert.deepEqual(classifyReplayError({ status: 503, message: 'Down' }), { terminal: false, status: 'pending' });
  assert.deepEqual(classifyReplayError({ status: 0, isNetwork: true, message: 'Offline' }), { terminal: false, status: 'pending' });

  // Retryable error retains pending replay.
  const netFail = await submitPendingReplay({
    uid, gameId,
    requestFn: async () => { const e = new Error('Offline'); e.status = 0; e.isNetwork = true; throw e; },
  });
  assert.deepEqual({ ok: netFail.ok, status: netFail.status, cleared: netFail.cleared }, { ok: false, status: 'pending', cleared: false });
  assert.ok(readPendingReplay(uid, gameId));

  // Concurrent duplicate submissions share one in-flight request and forward keepalive.
  let calls = 0;
  let sawKeepalive = false;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const req = async (_path, _body, _signal, opts) => {
    calls++;
    sawKeepalive = Boolean(opts?.keepalive);
    await gate;
    return { best: 1, verifiedStreak: 1, saved: true };
  };
  const p1 = submitPendingReplay({ uid, gameId, requestFn: req, keepalive: true });
  const p2 = submitPendingReplay({ uid, gameId, requestFn: req, keepalive: false });
  release();
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(calls, 1);
  assert.equal(sawKeepalive, true);
  assert.deepEqual(r1, r2);
  assert.equal(r1.ok, true);
  assert.equal(r1.status, 'saved');
  assert.equal(readPendingReplay(uid, gameId), null);

  // Lost response followed by ambiguous 409 clears pending with neutral conflict status (neither saved nor lost).
  writePendingReplay(uid, gameId, { sessionId: 's2', answers: ['lower'], streak: 2, expiresAt });
  const lost = await submitPendingReplay({
    uid, gameId,
    requestFn: async () => { const e = new Error('Session expired or already submitted.'); e.status = 409; throw e; },
  });
  assert.deepEqual({ ok: lost.ok, status: lost.status, cleared: lost.cleared }, { ok: false, status: 'conflict', cleared: true });
  assert.equal(readPendingReplay(uid, gameId), null);

  // Expired pending replay clears locally without hitting server.
  writePendingReplay(uid, gameId, { sessionId: 's3', answers: ['higher'], streak: 3, expiresAt: 100 });
  let hit = false;
  const expired = await submitPendingReplay({
    uid, gameId, now: 200,
    requestFn: async () => { hit = true; return { best: 3, verifiedStreak: 3, saved: true }; },
  });
  assert.equal(hit, false);
  assert.deepEqual(expired, { ok: false, status: 'expired', cleared: true });
  assert.equal(readPendingReplay(uid, gameId), null);

  // Quota error returns false without throwing.
  globalThis.window.localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
  assert.equal(writePendingReplay(uid, gameId, { sessionId: 's4', answers: ['higher'], streak: 1, expiresAt }), false);

  // Unavailable localStorage returns null safely.
  delete globalThis.window.localStorage;
  assert.equal(readPendingReplay(uid, gameId), null);
});
