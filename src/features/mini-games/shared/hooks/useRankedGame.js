import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../../../contexts/AuthContext.jsx';
import { readStorageJson, writeStorageJson } from '../utils/storage.js';
import { leagueRequest } from '../../../../lib/directoryApi.js';
import { buildCareerClues, CAREER_PATH_MAX_TRIES, getCareerPathPool, pickCareerPathTarget } from '../../career-path/engine/careerPathEngine.js';
import { createNextQuestion, evaluateComparison } from '../../higher-or-lower/engine/comparisonEngine.js';
import { createOddOneOutQuestion } from '../../odd-one-out/engine/oddOneOutEngine.js';
import { HOL_CATEGORY_BY_ID } from '../../higher-or-lower/engine/statCategories.js';
import { createSeededRng } from '../utils/seededRandom.js';
import { createAdvanceScheduler, REVEAL_MS } from '../utils/advanceTimer.js';
import { playCorrectSound, playIntenseTickSound, playWrongSound, triggerWinConfetti } from '../utils/soundEffects.js';

const preloaded = new Set();
function preloadImages(list) {
  if (typeof Image === 'undefined') return;
  for (const p of list) {
    const url = p?.image;
    if (!url || url.startsWith('data:') || preloaded.has(url)) continue;
    preloaded.add(url);
    const img = new Image();
    img.src = url;
  }
}

export function useRankedGame(id, players) {
  const { user } = useAuth();
  const path = 'play?game=' + id;
  const career = id === 'career-path';
  const odd = id === 'odd-one-out';
  const pool = useMemo(() => (career ? getCareerPathPool(players) : []), [career, players]);

  const savedCategory = () => {
    const c = readStorageJson('hol-last-category', 'f6');
    return HOL_CATEGORY_BY_ID.has(c) ? c : 'f6';
  };

  const [category, setCategoryState] = useState(() => (id === 'higher-or-lower' ? savedCategory() : 'mixed'));
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [question, setQuestion] = useState(null);
  const [target, setTarget] = useState(null);
  const [guesses, setGuesses] = useState([]);
  const [streak, setStreak] = useState(0);
  const [best, setBest] = useState(() => readStorageJson('league-best:' + user.uid + ':' + id, 0));
  const [isNewBest, setIsNewBest] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [gameOver, setGameOver] = useState(false);
  const [timeLeft, setTimeLeft] = useState(10);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  const sessionRef = useRef(null); // { sessionId, seed, category, serverBest, submitted }
  const rngRef = useRef(null);
  const recentRef = useRef([]);
  const roundRef = useRef(0);
  const answersRef = useRef([]);
  const currentRoundGuessesRef = useRef([]);
  const submittedRef = useRef(false);
  const schedulerRef = useRef(null);
  if (schedulerRef.current === null) schedulerRef.current = createAdvanceScheduler();
  const abortRef = useRef(null);

  const persistBest = useCallback((val) => {
    setBest(val);
    writeStorageJson('league-best:' + user.uid + ':' + id, val);
  }, [id, user.uid]);

  const submitReplay = useCallback(async (overrideAnswers) => {
    const s = sessionRef.current;
    if (!s || s.submitted) return true;
    const answers = overrideAnswers ?? answersRef.current;
    if (!answers.length) return true;
    s.submitted = true;
    submittedRef.current = true;
    setSaving(true);
    setSaveFailed(false);
    try {
      const res = await leagueRequest(path, { action: 'replay', sessionId: s.sessionId, answers });
      if (typeof res?.best === 'number') {
        s.serverBest = res.best;
        persistBest(res.best);
      }
      if (res?.saved) setIsNewBest(true);
      return true;
    } catch {
      s.submitted = false;
      submittedRef.current = false;
      setSaveFailed(true);
      return false;
    } finally {
      setSaving(false);
    }
  }, [path, persistBest]);

  const startSession = useCallback(async (cat = category) => {
    schedulerRef.current.clear();
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setError('');
    if (!players.length) return;

    // Submit any unsaved winning run before replacing its session; abort restart if save fails so the best isn't lost.
    const prev = sessionRef.current;
    if (prev && !prev.submitted && streak > (prev.serverBest || 0)) {
      const ok = await submitReplay();
      if (!ok) return;
    }
    setSaveFailed(false);

    try {
      const res = await leagueRequest(path, { action: 'session', category: cat }, controller.signal);
      if (controller.signal.aborted) return;
      sessionRef.current = {
        sessionId: res.sessionId,
        seed: res.seed,
        category: res.category,
        serverBest: res.best ?? 0,
        submitted: false,
      };
      submittedRef.current = false;
      persistBest(res.best ?? 0);
      setIsNewBest(false);
      answersRef.current = [];
      currentRoundGuessesRef.current = [];
      roundRef.current = 0;
      recentRef.current = [];
      setStreak(0);
      setRevealed(false);
      setSelectedId(null);
      setFeedback(null);
      setGameOver(false);
      setTimeLeft(10);

      if (career) {
        const nextT = pickCareerPathTarget(pool, [], `${res.seed}:0`);
        setTarget(nextT);
        setGuesses([]);
        preloadImages([nextT]);
      } else {
        const rng = createSeededRng(res.seed);
        rngRef.current = rng;
        if (odd) {
          const q = createOddOneOutQuestion(players, [], rng);
          setQuestion(q);
          recentRef.current = q ? [q.oddPlayerId] : [];
          preloadImages(q?.options || []);
        } else {
          const q = createNextQuestion(players, null, res.category, [], rng);
          setQuestion(q);
          recentRef.current = q ? [q.left.id, q.right.id] : [];
          preloadImages(q ? [q.left, q.right] : []);
        }
      }
      setReady(true);
    } catch (e) {
      if (!controller.signal.aborted) setError(e.message || 'Could not start game.');
    }
  }, [category, players, path, streak, submitReplay, persistBest, career, odd, pool]);

  const boot = useEffectEvent(() => startSession(category));
  useEffect(() => {
    boot();
    return () => {
      schedulerRef.current.clear();
      abortRef.current?.abort();
    };
  }, [path]);

  const finishRun = useCallback((finalStreak, message) => {
    setRevealed(true);
    setGameOver(true);
    setFeedback({ type: 'wrong', text: message });
    playWrongSound();
    const s = sessionRef.current;
    if (s && finalStreak > (s.serverBest || 0) && !submittedRef.current) {
      submitReplay();
    }
  }, [persistBest, submitReplay]);

  const onTimeout = useEffectEvent(() => {
    if (odd && question) {
      const oddName = question.options.find(p => p.id === question.oddPlayerId)?.name || 'Unknown';
      finishRun(streak, `Time's up! ${oddName} never played for ${question.team}.`);
    } else {
      finishRun(streak, "Time's up! Game Over.");
    }
  });

  useEffect(() => {
    if (!ready || career || !question || revealed || selectedId !== null || gameOver) return undefined;
    if (timeLeft <= 0) {
      onTimeout();
      return undefined;
    }
    if (timeLeft < 10 && (typeof document === 'undefined' || document.visibilityState === 'visible')) {
      playIntenseTickSound(timeLeft, 10);
    }
    const timer = setTimeout(() => setTimeLeft(t => t - 1), 1000);
    return () => clearTimeout(timer);
  }, [ready, career, question, revealed, selectedId, gameOver, timeLeft]);

  const submitGuess = useCallback((guess) => {
    if (!question || revealed || gameOver) return;
    const res = evaluateComparison(question.left, question.right, question.statKey, guess);
    answersRef.current = [...answersRef.current, guess];
    setRevealed(true);

    if (res.correct) {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      setFeedback({ type: 'correct', text: 'Correct!' });
      playCorrectSound();
      if (nextStreak > (sessionRef.current?.serverBest || 0)) setBest(nextStreak);

      // Build and preload the next card during the reveal window.
      const nextRecent = roundRef.current === 0
        ? [question.left.id, question.right.id]
        : [...recentRef.current.slice(-14), question.right.id];
      const nextQ = createNextQuestion(players, question.right, sessionRef.current?.category || category, nextRecent, rngRef.current);
      preloadImages(nextQ ? [nextQ.left, nextQ.right] : []);
      recentRef.current = nextRecent;
      roundRef.current += 1;

      schedulerRef.current.schedule(() => {
        setQuestion(nextQ);
        setRevealed(false);
        setFeedback(null);
        setTimeLeft(10);
      }, REVEAL_MS['higher-or-lower']);
    } else {
      finishRun(streak, 'Wrong! Game Over.');
    }
  }, [question, revealed, gameOver, streak, players, category, finishRun]);

  const submitPick = useCallback((playerId) => {
    if (!question || selectedId !== null || gameOver) return;
    setSelectedId(playerId);
    answersRef.current = [...answersRef.current, playerId];
    const isCorrect = playerId === question.oddPlayerId;

    if (isCorrect) {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      setFeedback({ type: 'correct', text: 'Correct!' });
      playCorrectSound();
      if (nextStreak > (sessionRef.current?.serverBest || 0)) setBest(nextStreak);

      const nextRecent = [...recentRef.current.slice(-14), question.oddPlayerId];
      const nextQ = createOddOneOutQuestion(players, nextRecent, rngRef.current);
      preloadImages(nextQ?.options || []);
      recentRef.current = nextRecent;
      roundRef.current += 1;

      schedulerRef.current.schedule(() => {
        setQuestion(nextQ);
        setSelectedId(null);
        setFeedback(null);
        setTimeLeft(10);
      }, REVEAL_MS['odd-one-out']);
    } else {
      const oddName = question.options.find(p => p.id === question.oddPlayerId)?.name || 'Unknown';
      finishRun(streak, `Wrong! ${oddName} never played for ${question.team}.`);
    }
  }, [question, selectedId, gameOver, streak, players, finishRun]);

  const submitCareerGuess = useCallback((player) => {
    if (!target || guesses.some(g => g.id === player.id)) return;
    const alreadyDone = guesses.some(g => g.id === target.id) || guesses.length >= CAREER_PATH_MAX_TRIES;
    if (alreadyDone) return;
    const nextGuesses = [...guesses, player];
    currentRoundGuessesRef.current = nextGuesses.map(g => g.id);
    setGuesses(nextGuesses);

    if (player.id === target.id) {
      answersRef.current = [...answersRef.current, currentRoundGuessesRef.current];
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      playCorrectSound();
      if (nextStreak >= 3) triggerWinConfetti();
      if (nextStreak > (sessionRef.current?.serverBest || 0)) {
        persistBest(nextStreak);
      }
      // Preload next career path target.
      const nextRecent = [...recentRef.current.slice(-15), target.id];
      const nextT = pickCareerPathTarget(pool, nextRecent, `${sessionRef.current?.seed}:${roundRef.current + 1}`);
      preloadImages([nextT]);
    } else {
      playWrongSound();
      if (nextGuesses.length >= CAREER_PATH_MAX_TRIES) {
        answersRef.current = [...answersRef.current, currentRoundGuessesRef.current];
        const s = sessionRef.current;
        if (s && streak > (s.serverBest || 0) && !submittedRef.current) {
          submitReplay();
        }
        setStreak(0);
      }
    }
  }, [target, guesses, streak, pool, persistBest, submitReplay]);

  const nextCareerRound = useCallback(() => {
    if (!target) return;
    const wonRound = guesses.some(g => g.id === target.id);
    const lostRound = !wonRound && guesses.length >= CAREER_PATH_MAX_TRIES;
    if (!wonRound) {
      startSession(category);
      return;
    }
    const nextRecent = [...recentRef.current.slice(-15), target.id];
    const nextIdx = roundRef.current + 1;
    const nextT = pickCareerPathTarget(pool, nextRecent, `${sessionRef.current?.seed}:${nextIdx}`);
    recentRef.current = nextRecent;
    roundRef.current = nextIdx;
    currentRoundGuessesRef.current = [];
    setTarget(nextT);
    setGuesses([]);
    preloadImages([nextT]);
  }, [target, guesses, pool, category, startSession]);

  const restart = useCallback(() => startSession(category), [startSession, category]);
  const setCategory = useCallback((cat) => {
    if (!HOL_CATEGORY_BY_ID.has(cat)) return;
    if (id === 'higher-or-lower') writeStorageJson('hol-last-category', cat);
    setCategoryState(cat);
    startSession(cat);
  }, [id, startSession]);

  if (!ready || error) return { error, retry: () => startSession(category) };

  const leaderboardUrl = '/mini-games/leaderboards?game=' + id;
  const suffix = saveFailed ? " (Couldn't save — try again)" : isNewBest && gameOver ? ' New best!' : '';
  const baseFeedback = feedback && (feedback.type === 'wrong' && suffix ? { ...feedback, text: feedback.text + suffix } : feedback);

  if (career) {
    const won = guesses.some(g => g.id === target?.id);
    const lost = !won && guesses.length >= CAREER_PATH_MAX_TRIES;
    const isFinished = won || lost;
    const clues = buildCareerClues(target);
    return {
      game: {
        pool, target, guesses, won, lost, isFinished, clues,
        revealedCluesCount: isFinished ? clues.length : Math.min(clues.length, guesses.length + 1),
        usedPlayerIds: guesses.map(g => g.id),
        streak, stats: { bestStreak: best }, leaderboardUrl,
        busy: false, gameOver: lost, isNewBest, saving, saveFailed,
        submitGuess: submitCareerGuess,
        nextRound: nextCareerRound,
      },
    };
  }

  if (odd) {
    return {
      game: {
        question, streak, timeLeft, selectedId,
        feedback: baseFeedback, gameOver, isNewBest, saving, saveFailed, leaderboardUrl,
        stats: { bestStreak: best }, busy: false,
        submitPick, restart, retrySave: saveFailed ? () => submitReplay() : null,
      },
    };
  }

  return {
    game: {
      category, setCategory, question, streak, timeLeft, revealed,
      feedback: baseFeedback, gameOver, isNewBest, saving, saveFailed, leaderboardUrl,
      stats: { bestStreak: best }, busy: false,
      submitGuess, restart, retrySave: saveFailed ? () => submitReplay() : null,
    },
  };
}
