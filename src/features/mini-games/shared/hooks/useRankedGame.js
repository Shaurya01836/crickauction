import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../../../contexts/AuthContext.jsx';
import { writeStorageJson } from '../utils/storage.js';
import { leagueRequest } from '../../../../lib/directoryApi.js';
import { buildCareerClues, getCareerPathPool } from '../../career-path/engine/careerPathEngine.js';
import { evaluateComparison } from '../../higher-or-lower/engine/comparisonEngine.js';
import { REVEAL_MS } from '../utils/advanceTimer.js';
import { playCorrectSound, playIntenseTickSound, playWrongSound, triggerWinConfetti } from '../utils/soundEffects.js';

export function useRankedGame(id, players) {
  const { user } = useAuth();
  const path = 'play?game=' + id;
  const career = id === 'career-path';
  const odd = id === 'odd-one-out';
  const byId = useMemo(() => new Map(players.map(p => [p.id, p])), [players]);
  const pool = useMemo(() => career ? getCareerPathPool(players) : [], [career, players]);
  const [run, setRun] = useState(null);
  const [reveal, setReveal] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(10);
  const pending = useRef(null);
  const category = (reveal?.question || run?.question)?.category || 'mixed';

  const best = run?.best;
  useEffect(() => {
    if (best != null) writeStorageJson('league-best:' + user.uid + ':' + id, best);
  }, [id, user.uid, best]);

  async function send(body, optimisticReveal = null) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError('');
    if (optimisticReveal) setReveal(optimisticReveal);
    try {
      let result;
      try {
        result = await leagueRequest(path, body, controller.signal);
      } catch (e) {
        if (controller.signal.aborted || !body || (e.status && e.status < 500 && e.status !== 409)) throw e;
        // Recover the saved turn without submitting a guess twice.
        result = await leagueRequest(path, null, controller.signal);
      }
      if (controller.signal.aborted) return;
      if (result.flagged) {
        setRun(null);
        setReveal(null);
        throw new Error('Run stopped after repeated unusually fast answers. Your previous best is saved.');
      }
      const answering = body?.action === 'answer';
      if (answering && result.runId !== run.runId) throw new Error('A new game started in another tab.');
      const current = optimisticReveal?.question || reveal?.question || run?.question;
      if (!result.question && (!current || result.runId !== run?.runId)) {
        setRun(null);
        setReveal(null);
        throw new Error('This game ended. Try again to start a new one.');
      }
      const correct = answering && result.correct === true;
      if (!optimisticReveal || optimisticReveal.correct !== correct) {
        if (correct) {
          playCorrectSound();
          if (career && result.streak >= 3) triggerWinConfetti();
        } else if (result.correct === false) playWrongSound();
      }
      const startedAt = optimisticReveal?.startedAt ?? performance.now();
      const alreadyElapsed = !career && correct && optimisticReveal && (performance.now() - startedAt) >= REVEAL_MS[id];
      setReveal(alreadyElapsed ? null : (correct || !result.question ? {
        question: current, correct, pick: answering ? body.pick : null,
        answerId: optimisticReveal?.answerId,
        startedAt,
      } : null));
      setRun(result);
    } catch (e) {
      if (!controller.signal.aborted) {
        if (optimisticReveal) setReveal(null);
        setError(e.message);
      }
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  const open = () => send({ action: 'open', category: 'f6' });
  const start = useEffectEvent(open);
  useEffect(() => {
    start();
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [path]);

  function answer(pick) {
    if (!run?.question || reveal || busy || error) return;
    // Show instant feedback in Higher or Lower and Odd One Out while the server stays authoritative.
    let optimistic = null;
    if (pick !== null && id === 'higher-or-lower') {
      const q = run.question;
      const left = byId.get(q.left);
      const right = byId.get(q.right);
      if (left && right) {
        const { correct } = evaluateComparison(left, right, q.statKey, pick);
        optimistic = { question: q, correct, pick, startedAt: performance.now() };
        if (correct) playCorrectSound();
        else playWrongSound();
      }
    } else if (pick !== null && odd) {
      const q = run.question;
      const chosen = byId.get(pick);
      const oddPlayer = q.options.map(pid => byId.get(pid)).find(p => p && !p.teams?.includes(q.team));
      if (chosen && oddPlayer) {
        const correct = chosen.id === oddPlayer.id;
        optimistic = { question: q, correct, pick, answerId: oddPlayer.id, startedAt: performance.now() };
        if (correct) playCorrectSound();
        else playWrongSound();
      }
    }
    return send({ action: 'answer', turn: run.turn, pick, reveal: true }, optimistic);
  }
  const timeout = useEffectEvent(() => answer(null));
  useEffect(() => {
    if (busy || error || !run?.question || career) return;
    if (reveal) {
      const elapsed = reveal.startedAt ? performance.now() - reveal.startedAt : 0;
      const timer = setTimeout(() => setReveal(null), Math.max(0, REVEAL_MS[id] - elapsed));
      return () => clearTimeout(timer);
    }
    let timer;
    function tick() {
      const left = Math.max(0, run.end - performance.now());
      const next = Math.min(10, Math.ceil(left / 1000));
      setSeconds(next);
      if (!next) return timeout();
      if (next < 10 && (typeof document === 'undefined' || document.visibilityState === 'visible')) {
        playIntenseTickSound(next, 10);
      }
      timer = setTimeout(tick, left - (next - 1) * 1000 + 1);
    }
    tick();
    return () => clearTimeout(timer);
  }, [busy, error, run, reveal, id, career]);

  if (!run || error) return { error, retry: run?.question ? () => send(null) : open };
  const q = reveal?.question || run.question;
  const gameOver = !run.question;
  const restart = (cat = category) => send({ action: 'start', replace: run.turn, category: cat });
  const game = {
    busy, streak: run.streak, stats: { bestStreak: run.best }, gameOver,
    restart: () => restart(), timeLeft: run.timedOut ? 0 : seconds,
  };
  if (career) {
    const target = reveal ? byId.get(reveal.correct ? reveal.pick : run.answer) : { teams: q.teams };
    const usedPlayerIds = reveal?.pick ? [...q.guesses, reveal.pick] : q.guesses;
    const clues = reveal ? buildCareerClues(target) : q.clues;
    return { game: {
      ...game, pool, target, usedPlayerIds, guesses: usedPlayerIds.map(p => byId.get(p)),
      won: !!reveal?.correct, isFinished: !!reveal, streak: gameOver ? 0 : run.streak,
      revealedCluesCount: clues.length,
      clues: ['Role & Country', 'IPL Era', 'Name Hint'].map((label, i) => clues[i] || { label }),
      submitGuess: player => answer(player.id),
      nextRound: () => reveal?.correct ? setReveal(null) : restart(),
    } };
  }
  const answerId = reveal?.correct ? reveal.pick : (run.answer ?? reveal?.answerId);
  const wrong = (run.timedOut ? "Time's up! " : 'Wrong! ') +
    (odd ? byId.get(answerId)?.name + ' never played for ' + q.team + '.' : 'Game Over.');
  game.feedback = reveal && (reveal.correct ? { type: 'correct', text: 'Correct!' } : { type: 'wrong', text: wrong });
  if (odd) return { game: {
    ...game, question: { team: q.team, options: q.options.map(p => byId.get(p)), oddPlayerId: answerId },
    selectedId: reveal?.pick ?? null, submitPick: answer,
  } };
  return { game: {
    ...game, category, setCategory: restart, revealed: !!reveal, submitGuess: answer,
    question: { left: byId.get(q.left), right: byId.get(q.right), statKey: q.statKey },
  } };
}
