import dataset from '../public/data/ipl-mini-games.json' with { type: 'json' };
import { HOL_CATEGORY_BY_ID } from '../src/features/mini-games/higher-or-lower/engine/statCategories.js';
import { REVEAL_MS } from '../src/features/mini-games/shared/utils/advanceTimer.js';
import { createSeededRng } from '../src/features/mini-games/shared/utils/seededRandom.js';
import { createOddOneOutQuestion } from '../src/features/mini-games/odd-one-out/engine/oddOneOutEngine.js';
import { createNextQuestion, evaluateComparison } from '../src/features/mini-games/higher-or-lower/engine/comparisonEngine.js';
import { createStatDuelQuestion } from '../src/features/mini-games/stat-duel/statDuel.js';
import { buildCareerClues, CAREER_PATH_MAX_TRIES, getCareerPathPool, pickCareerPathTarget } from '../src/features/mini-games/career-path/engine/careerPathEngine.js';

const players = dataset.players;
const byId = new Map(players.map(p => [p.id, p]));
const career = getCareerPathPool(players);
export const games = ['odd-one-out', 'higher-or-lower', 'career-path', 'stat-duel'];

function question(game, previous, now, category = previous?.category || 'mixed') {
  const recent = previous?.recent || [];
  const round = previous ? (previous.round ?? 0) + 1 : 0;
  const deadline = now + 10000;
  if (game === 'odd-one-out') {
    const { team, options, oddPlayerId } = createOddOneOutQuestion(players, recent, Math.random, round);
    return { team, options: options.map(p => p.id), answer: oddPlayerId, deadline, round, recent: [...recent.slice(-14), oddPlayerId] };
  }
  if (game === 'higher-or-lower') {
    const { left, right, statKey } = createNextQuestion(players, byId.get(previous?.right), category, recent, Math.random, round);
    const { actual } = evaluateComparison(left, right, statKey, 'higher');
    return { left: left.id, right: right.id, category, statKey, answer: actual, deadline, round,
      recent: previous ? [...recent.slice(-14), right.id] : [left.id, right.id] };
  }
  if (game === 'stat-duel') {
    const q = createStatDuelQuestion(players, recent, Math.random, round);
    return { ...q, deadline: now + 12000, round, recent: [...recent.slice(-14), q.id] };
  }
  const target = pickCareerPathTarget(career, recent, crypto.randomUUID(), round);
  return { answer: target.id, teams: target.path || target.teams, guesses: [], round, recent: [...recent.slice(-15), target.id] };
}

function view(state) {
  const { answer, recent: _recent, issuedAt: _issuedAt, rapid: _rapid, runId: _runId, round: _round, ...visible } = state;
  if (visible.guesses) visible.clues = buildCareerClues(byId.get(answer)).slice(0, visible.guesses.length + 1);
  return visible;
}

function snapshot(state, turn, streak, best, receivedAt) {
  const now = Date.now();
  const data = { turn, runId: state.runId, streak, best, now, receivedAt };
  if (state.finished) return { ...data, question: null, ...state.finished };
  if (state.deadline && state.deadline <= now) {
    return { ...data, question: null, answer: state.answer, timedOut: true };
  }
  return { ...data, question: view(state) };
}

// A closed tab can miss the timeout that confirms a short run of quick answers.
export async function confirmExpiredBest(db, code, row, state) {
  if (!state?.deadline || state.deadline > Date.now() || state.finished || row.streak <= row.best) return;
  const saved = await db.prepare(`UPDATE league_runs SET best=streak
    WHERE code=? AND game=? AND turn=? AND streak>best RETURNING best`)
    .bind(code, row.game, row.turn).first();
  if (saved) row.best = saved.best;
  else {
    // Another tab confirmed the score or replaced the turn while this request was waiting.
    const current = await db.prepare('SELECT best FROM league_runs WHERE code=? AND game=?').bind(code, row.game).first();
    if (current) row.best = current.best;
  }
}

export async function recoverRun(db, code, game, reply, receivedAt) {
  const row = await db.prepare('SELECT game,state,turn,streak,best FROM league_runs WHERE code=? AND game=?')
    .bind(code, game).first();
  if (!row?.state) return reply({ error: 'No saved run. Start a new run.' }, 404);
  const state = JSON.parse(row.state);
  await confirmExpiredBest(db, code, row, state);
  return reply(snapshot(state, row.turn, row.streak, row.best, receivedAt));
}

const SESSION_TTL_MS = 30 * 60_000;
const MAX_REPLAY_LEN = 500;

function replayStreak(game, seed, category, answers) {
  if (!Array.isArray(answers) || answers.length > MAX_REPLAY_LEN) return null;
  let score = 0;
  if (game === 'career-path') {
    let recent = [];
    for (let i = 0; i < answers.length; i++) {
      const guesses = answers[i];
      if (!Array.isArray(guesses) || !guesses.length || guesses.length > CAREER_PATH_MAX_TRIES) return null;
      const target = pickCareerPathTarget(career, recent, `${seed}:${i}`, i);
      if (!target) return null;
      const seen = new Set();
      let hit = false;
      for (const gid of guesses) {
        if (typeof gid !== 'string' || seen.has(gid) || !career.some(p => p.id === gid)) return null;
        seen.add(gid);
        if (gid === target.id) { hit = true; break; }
      }
      if (!hit) break;
      score++;
      recent = [...recent.slice(-15), target.id];
    }
    return score;
  }
  const rng = createSeededRng(seed);
  let recent = [];
  let prev = null;
  for (let i = 0; i < answers.length; i++) {
    const pick = answers[i];
    if (game === 'odd-one-out') {
      const q = createOddOneOutQuestion(players, recent, rng, i);
      if (!q || !q.options.some(o => o.id === pick)) return null;
      if (pick !== q.oddPlayerId) break;
      score++;
      recent = [...recent.slice(-14), q.oddPlayerId];
    } else if (game === 'stat-duel') {
      const q = createStatDuelQuestion(players, recent, rng, i);
      if (!q || (pick !== 'over' && pick !== 'under')) return null;
      if (pick !== q.answer) break;
      score++;
      recent = [...recent.slice(-14), q.id];
    } else {
      const q = createNextQuestion(players, prev, category, recent, rng, i);
      if (!q || (pick !== 'higher' && pick !== 'lower')) return null;
      if (!evaluateComparison(q.left, q.right, q.statKey, pick).correct) break;
      score++;
      recent = i === 0 ? [q.left.id, q.right.id] : [...recent.slice(-14), q.right.id];
      prev = q.right;
    }
  }
  return score;
}

export async function play(db, code, game, input, reply, receivedAt) {
  const turn = crypto.randomUUID();
  if (input.action === 'session') {
    const category = input.category ?? 'mixed';
    if (!HOL_CATEGORY_BY_ID.has(category)) return reply({ error: 'Unknown category.' }, 400);
    const issuedAt = Date.now();
    const expiresAt = issuedAt + SESSION_TTL_MS;
    const seed = crypto.randomUUID();
    const state = { mode: 'replay', seed, category, issuedAt, expiresAt, used: false, runId: turn };
    const saved = await db.prepare(`INSERT INTO league_runs(code,game,turn,state,streak) VALUES (?,?,?,?,0)
      ON CONFLICT(code,game) DO UPDATE SET turn=excluded.turn,state=excluded.state,streak=0
      RETURNING best`).bind(code, game, turn, JSON.stringify(state)).first();
    return reply({ sessionId: turn, seed, category, best: saved?.best ?? 0, expiresAt, now: issuedAt });
  }
  if (input.action === 'replay') {
    const row = await db.prepare('SELECT state,best FROM league_runs WHERE code=? AND game=? AND turn=?')
      .bind(code, game, input.sessionId).first();
    if (!row?.state) return reply({ error: 'Session expired or already submitted.' }, 409);
    const state = JSON.parse(row.state);
    if (state.mode !== 'replay' || state.used) return reply({ error: 'Session already submitted.' }, 409);
    if (receivedAt > state.expiresAt) return reply({ error: 'Session expired. Start a new run.' }, 409);
    const verified = replayStreak(game, state.seed, state.category, input.answers);
    if (verified === null) return reply({ error: 'Invalid replay data.' }, 400);
    const consumed = { ...state, used: true, finished: { verified } };
    const saved = await db.prepare(`UPDATE league_runs SET turn=?, state=?, streak=?, best=max(best, ?)
      WHERE code=? AND game=? AND turn=? RETURNING best`)
      .bind(turn, JSON.stringify(consumed), verified, verified, code, game, input.sessionId).first();
    if (!saved) return reply({ error: 'Session already submitted.' }, 409);
    return reply({ best: saved.best, verifiedStreak: verified, saved: verified > row.best });
  }
  if (input.action === 'start' || input.action === 'open') {
    const category = input.category ?? 'mixed';
    if (!HOL_CATEGORY_BY_ID.has(category)) return reply({ error: 'Unknown category.' }, 400);
    const issuedAt = Date.now();
    const state = { ...question(game, null, issuedAt, category), issuedAt, runId: turn };
    // A confirmation from another tab must not replace a more recent turn.
    const saved = await db.prepare(`INSERT INTO league_runs(code,game,turn,state) VALUES (?,?,?,?)
      ON CONFLICT(code,game) DO UPDATE SET turn=excluded.turn,state=excluded.state,streak=0,
        best=max(league_runs.best,league_runs.streak)
      WHERE league_runs.state IS NULL OR json_extract(league_runs.state,'$.finished') IS NOT NULL
        OR json_extract(league_runs.state,'$.deadline') <= ? OR league_runs.turn=?
        OR (?='open' AND league_runs.streak=0 AND json_extract(league_runs.state,'$.issuedAt') < ? - 1000)
      RETURNING best`)
      .bind(code, game, turn, JSON.stringify(state), receivedAt, input.action === 'start' && typeof input.replace === 'string' ? input.replace : null, input.action, receivedAt).first();
    if (!saved && input.action === 'open') return recoverRun(db, code, game, reply, receivedAt);
    if (!saved) return reply({ error: 'A saved run is still active. Resume it before replacing it.' }, 409);
    return reply(snapshot(state, turn, 0, saved.best, receivedAt));
  }

  const row = await db.prepare('SELECT state,streak,best FROM league_runs WHERE code=? AND game=? AND turn=?')
    .bind(code, game, input.turn).first();
  const stale = () => reply({ error: 'This turn already ended. Start a new run.' }, 409);
  if (!row?.state) return stale();
  const state = JSON.parse(row.state);
  if (state.finished) return stale();
  const pick = input.pick;
  const expired = state.deadline && receivedAt >= state.deadline;
  // A client clock is only an estimate. Early timeout checks never consume a turn.
  if (pick === null && state.deadline && !expired) {
    return reply(snapshot(state, input.turn, row.streak, row.best, receivedAt));
  }
  const valid = state.guesses ? career.some(p => p.id === pick) && !state.guesses.includes(pick)
    : pick === null || (state.options || ['higher', 'lower']).includes(pick);
  if (!valid) return reply({ error: 'Choose a valid answer.' }, 400);
  const correct = !expired && pick === state.answer;
  // A single quick tap is common. Stop only sustained, sub-300 ms correct answers.
  const rapid = correct && receivedAt - state.issuedAt < 300 ? (state.rapid || 0) + 1 : 0;
  const flagged = rapid >= 6;
  const streak = flagged ? row.streak - state.rapid : row.streak + Number(correct);
  const issuedAt = Date.now();
  let next = null;
  if (correct && !flagged) {
    // The regular game shows the previous answer briefly before the next timer starts.
    const reveal = input.reveal ? REVEAL_MS[game] || 0 : 0;
    next = { ...question(game, state, issuedAt + reveal), issuedAt, rapid, runId: state.runId };
  }
  else if (!correct && state.guesses && state.guesses.length + 1 < CAREER_PATH_MAX_TRIES) {
    state.guesses.push(pick);
    next = state;
  }
  const result = next || { runId: state.runId, finished: flagged ? { flagged: true }
    : { answer: state.answer, timedOut: Boolean(expired || pick === null) } };

  // Consume exactly one turn even when two tabs answer simultaneously.
  // Keep fast answers provisional until the sequence ends, including in cached rankings.
  const best = rapid ? row.best : Math.max(streak, row.best);
  const saved = await db.prepare(`UPDATE league_runs SET turn=?, state=?, streak=?${best > row.best ? ', best=?' : ''}
    WHERE code=? AND game=? AND turn=? RETURNING best`)
    .bind(turn, JSON.stringify(result), streak, ...(best > row.best ? [best] : []), code, game, input.turn).first();
  if (!saved) return stale();
  if (flagged) console.warn('[ranked-speed-review]', { game, runId: state.runId, streak, rapid });
  return reply({ ...snapshot(result, turn, streak, saved.best, receivedAt), correct: correct && !flagged });
}
