import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../../../contexts/AuthContext.jsx';
import { readStorageJson, writeStorageJson } from '../utils/storage.js';
import { leagueRequest } from '../../../../lib/directoryApi.js';
import { buildCareerClues, CAREER_PATH_MAX_TRIES, getCareerPathPool, pickCareerPathTarget } from '../../career-path/engine/careerPathEngine.js';
import { createNextQuestion, evaluateComparison } from '../../higher-or-lower/engine/comparisonEngine.js';
import { createOddOneOutQuestion } from '../../odd-one-out/engine/oddOneOutEngine.js';
import { createStatDuelQuestion } from '../../stat-duel/statDuel.js';
import { HOL_CATEGORY_BY_ID } from '../../higher-or-lower/engine/statCategories.js';
import { createSeededRng } from '../utils/seededRandom.js';
import { readPendingReplay, writePendingReplay, submitPendingReplay } from '../utils/pendingReplay.js';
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

const pendingUnmountTimers = new Map();

export function useRankedGame(id, players) {
  const { user } = useAuth();
  const path = 'play?game=' + id;
  const career = id === 'career-path';
  const odd = id === 'odd-one-out';
  const duel = id === 'stat-duel';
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
  const [saveStatus, setSaveStatus] = useState('idle');

  const sessionRef = useRef(null); // { sessionId, seed, category, serverBest, expiresAt, submitted }
  const rngRef = useRef(null);
  const recentRef = useRef([]);
  const roundRef = useRef(0);
  const answersRef = useRef([]);
  const currentRoundGuessesRef = useRef([]);
  const streakRef = useRef(0);
  const gameOverRef = useRef(false);
  const readyRef = useRef(false);
  const mountedRef = useRef(true);
  const submittedRef = useRef(false);
  const schedulerRef = useRef(null);
  if (schedulerRef.current === null) schedulerRef.current = createAdvanceScheduler();
  const abortRef = useRef(null);

  useEffect(() => {
    streakRef.current = streak;
  }, [streak]);
  useEffect(() => {
    gameOverRef.current = gameOver;
  }, [gameOver]);
  useEffect(() => {
    readyRef.current = ready;
  }, [ready]);

  const persistBest = useCallback((val) => {
    setBest(val);
    writeStorageJson('league-best:' + user.uid + ':' + id, val);
  }, [id, user.uid]);

  const persistPending = useCallback((finalAnswers, finalStreak) => {
    const s = sessionRef.current;
    if (!s || s.submitted || finalStreak <= (s.serverBest || 0) || !finalAnswers.length) return;
    writePendingReplay(user.uid, id, {
      sessionId: s.sessionId,
      answers: finalAnswers,
      streak: finalStreak,
      expiresAt: s.expiresAt,
    });
  }, [id, user.uid]);

  const currentPendingRecord = useCallback(() => {
    const s = sessionRef.current;
    return (
      s && !s.submitted && streakRef.current > (s.serverBest || 0) && answersRef.current.length
        ? {
            sessionId: s.sessionId,
            answers: answersRef.current,
            streak: streakRef.current,
            expiresAt: s.expiresAt,
          }
        : readPendingReplay(user.uid, id)
    );
  }, [id, user.uid]);

  const submitReplay = useCallback(async (overrideRecord, { keepalive = false } = {}) => {
    const s = sessionRef.current;
    const record = overrideRecord ?? currentPendingRecord();
    if (!record) return { ok: true, status: 'idle', cleared: false };
    const isCurrent = Boolean(s && record.sessionId === s.sessionId);
    if (isCurrent && s.submitted) return { ok: true, status: 'saved', cleared: false };

    if (mountedRef.current) {
      setSaving(true);
      setSaveFailed(false);
      setSaveStatus('saving');
    }

    const result = await submitPendingReplay({
      uid: user.uid,
      gameId: id,
      record,
      requestFn: leagueRequest,
      keepalive,
    });

    if (isCurrent && (result.ok || result.cleared)) {
      s.submitted = true;
      submittedRef.current = true;
    }

    if (mountedRef.current) {
      setSaving(false);
      if (result.ok) {
        if (typeof result.best === 'number') {
          if (isCurrent) s.serverBest = result.best;
          persistBest(result.best);
        }
        if (result.saved) setIsNewBest(true);
        setSaveFailed(false);
        setSaveStatus('saved');
      } else if (result.status === 'pending') {
        setSaveFailed(true);
        setSaveStatus('pending');
      } else {
        setSaveFailed(false);
        setSaveStatus(result.status === 'expired' ? 'expired' : result.status === 'conflict' ? 'conflict' : 'idle');
      }
    }
    return result;
  }, [id, user.uid, persistBest, currentPendingRecord]);

  const startSession = useCallback(async (cat = category) => {
    schedulerRef.current.clear();
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setError('');
    if (!players.length) return;

    // Flush any unsent winning run or persisted pending replay before requesting a new session.
    const pending = currentPendingRecord();
    if (pending) {
      const recovered = await submitReplay(pending);
      if (controller.signal.aborted) return;
      if (recovered.status === 'pending') {
        if (!readyRef.current) {
          setError('Pending score could not sync. Check your connection and retry.');
        }
        return;
      }
    }
    setSaveFailed(false);
    setSaveStatus('idle');

    try {
      const res = await leagueRequest(path, { action: 'session', category: cat }, controller.signal);
      if (controller.signal.aborted) return;
      sessionRef.current = {
        sessionId: res.sessionId,
        seed: res.seed,
        category: res.category,
        serverBest: res.best ?? 0,
        expiresAt: Number.isFinite(res.expiresAt) ? res.expiresAt : Date.now() + 30 * 60_000,
        submitted: false,
      };
      submittedRef.current = false;
      persistBest(res.best ?? 0);
      setIsNewBest(false);
      answersRef.current = [];
      currentRoundGuessesRef.current = [];
      roundRef.current = 0;
      recentRef.current = [];
      streakRef.current = 0;
      gameOverRef.current = false;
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
        } else if (duel) {
          const q = createStatDuelQuestion(players, [], rng);
          setQuestion(q);
          recentRef.current = q ? [q.id] : [];
          preloadImages(q ? [q] : []);
          setTimeLeft(12);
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
  }, [category, players, path, id, user.uid, currentPendingRecord, submitReplay, persistBest, career, odd, pool]);

  const boot = useEffectEvent(() => startSession(category));
  const flushOnExit = useEffectEvent((keepalive) => {
    const pending = currentPendingRecord();
    if (pending) submitPendingReplay({ uid: user.uid, gameId: id, record: pending, requestFn: leagueRequest, keepalive });
  });
  const onOnline = useEffectEvent(() => {
    const pending = readPendingReplay(user.uid, id);
    if (!pending) return;
    const s = sessionRef.current;
    // Never finalize an active run on reconnect; only sync finished or orphaned pending replays.
    if (!gameOverRef.current && s && pending.sessionId === s.sessionId) return;
    submitReplay(pending);
  });

  useEffect(() => {
    mountedRef.current = true;
    const unmountKey = `${user.uid}:${id}`;
    const prevTimer = pendingUnmountTimers.get(unmountKey);
    if (prevTimer) {
      clearTimeout(prevTimer);
      pendingUnmountTimers.delete(unmountKey);
      // Strict Mode aborted the first mount's in-flight session request; restart if no session exists yet.
      if (!sessionRef.current && !readyRef.current) boot();
    } else {
      boot();
    }
    const handlePageHide = () => flushOnExit(true);
    const handleOnline = () => onOnline();
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', handlePageHide);
      window.addEventListener('online', handleOnline);
    }
    return () => {
      mountedRef.current = false;
      schedulerRef.current.clear();
      abortRef.current?.abort();
      if (typeof window !== 'undefined') {
        window.removeEventListener('pagehide', handlePageHide);
        window.removeEventListener('online', handleOnline);
      }
      // Defer unmount flush by one macrotask so React Strict Mode's immediate remount cancels it.
      const timer = setTimeout(() => {
        pendingUnmountTimers.delete(unmountKey);
        flushOnExit(true);
      }, 0);
      pendingUnmountTimers.set(unmountKey, timer);
    };
  }, [path, id, user.uid]);

  const finishRun = useCallback((finalStreak) => {
    gameOverRef.current = true;
    setRevealed(true);
    setGameOver(true);
    setFeedback({ type: 'wrong' });
    playWrongSound();
    const s = sessionRef.current;
    if (s && finalStreak > (s.serverBest || 0) && !submittedRef.current) {
      persistPending(answersRef.current, finalStreak);
      submitReplay();
    }
  }, [persistPending, submitReplay]);

  const onTimeout = useEffectEvent(() => finishRun(streak));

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

  const submitDuelGuess = useCallback((guess) => {
    if (!question || revealed || gameOver) return;
    if (guess !== 'over' && guess !== 'under') return;
    const nextAnswers = [...answersRef.current, guess];
    answersRef.current = nextAnswers;
    setRevealed(true);

    if (guess === question.answer) {
      const nextStreak = streak + 1;
      streakRef.current = nextStreak;
      setStreak(nextStreak);
      setFeedback({ type: 'correct' });
      playCorrectSound();
      if (nextStreak > (sessionRef.current?.serverBest || 0)) {
        setBest(nextStreak);
        persistPending(nextAnswers, nextStreak);
      }

      const nextRecent = [...recentRef.current.slice(-14), question.id];
      const nextRound = roundRef.current + 1;
      const nextQ = createStatDuelQuestion(players, nextRecent, rngRef.current, nextRound);
      preloadImages(nextQ ? [nextQ] : []);
      recentRef.current = nextRecent;
      roundRef.current = nextRound;

      schedulerRef.current.schedule(() => {
        setQuestion(nextQ);
        setRevealed(false);
        setFeedback(null);
        setTimeLeft(12);
      }, REVEAL_MS['stat-duel']);
    } else {
      finishRun(streak);
    }
  }, [question, revealed, gameOver, streak, players, finishRun, persistPending]);

  const submitGuess = useCallback((guess) => {
    if (!question || revealed || gameOver) return;
    const res = evaluateComparison(question.left, question.right, question.statKey, guess);
    const nextAnswers = [...answersRef.current, guess];
    answersRef.current = nextAnswers;
    setRevealed(true);

    if (res.correct) {
      const nextStreak = streak + 1;
      streakRef.current = nextStreak;
      setStreak(nextStreak);
      setFeedback({ type: 'correct' });
      playCorrectSound();
      if (nextStreak > (sessionRef.current?.serverBest || 0)) {
        setBest(nextStreak);
        persistPending(nextAnswers, nextStreak);
      }

      // Build and preload the next card during the reveal window.
      const nextRecent = roundRef.current === 0
        ? [question.left.id, question.right.id]
        : [...recentRef.current.slice(-14), question.right.id];
      const nextRound = roundRef.current + 1;
      const nextQ = createNextQuestion(players, question.right, sessionRef.current?.category || category, nextRecent, rngRef.current, nextRound);
      preloadImages(nextQ ? [nextQ.left, nextQ.right] : []);
      recentRef.current = nextRecent;
      roundRef.current = nextRound;

      schedulerRef.current.schedule(() => {
        setQuestion(nextQ);
        setRevealed(false);
        setFeedback(null);
        setTimeLeft(10);
      }, REVEAL_MS['higher-or-lower']);
    } else {
      finishRun(streak);
    }
  }, [question, revealed, gameOver, streak, players, category, finishRun, persistPending]);

  const submitPick = useCallback((playerId) => {
    if (!question || selectedId !== null || gameOver) return;
    setSelectedId(playerId);
    const nextAnswers = [...answersRef.current, playerId];
    answersRef.current = nextAnswers;
    const isCorrect = playerId === question.oddPlayerId;

    if (isCorrect) {
      const nextStreak = streak + 1;
      streakRef.current = nextStreak;
      setStreak(nextStreak);
      setFeedback({ type: 'correct' });
      playCorrectSound();
      if (nextStreak > (sessionRef.current?.serverBest || 0)) {
        setBest(nextStreak);
        persistPending(nextAnswers, nextStreak);
      }

      const nextRecent = [...recentRef.current.slice(-14), question.oddPlayerId];
      const nextRound = roundRef.current + 1;
      const nextQ = createOddOneOutQuestion(players, nextRecent, rngRef.current, nextRound);
      preloadImages(nextQ?.options || []);
      recentRef.current = nextRecent;
      roundRef.current = nextRound;

      schedulerRef.current.schedule(() => {
        setQuestion(nextQ);
        setSelectedId(null);
        setFeedback(null);
        setTimeLeft(10);
      }, REVEAL_MS['odd-one-out']);
    } else {
      finishRun(streak);
    }
  }, [question, selectedId, gameOver, streak, players, finishRun, persistPending]);

  const submitCareerGuess = useCallback((player) => {
    if (!target || guesses.some(g => g.id === player.id)) return;
    const alreadyDone = guesses.some(g => g.id === target.id) || guesses.length >= CAREER_PATH_MAX_TRIES;
    if (alreadyDone) return;
    const nextGuesses = [...guesses, player];
    currentRoundGuessesRef.current = nextGuesses.map(g => g.id);
    setGuesses(nextGuesses);

    if (player.id === target.id) {
      const nextAnswers = [...answersRef.current, currentRoundGuessesRef.current];
      answersRef.current = nextAnswers;
      const nextStreak = streak + 1;
      streakRef.current = nextStreak;
      setStreak(nextStreak);
      playCorrectSound();
      if (nextStreak >= 3) triggerWinConfetti();
      if (nextStreak > (sessionRef.current?.serverBest || 0)) {
        // Keep provisional best in UI state only until the server validates the replay.
        setBest(nextStreak);
        persistPending(nextAnswers, nextStreak);
      }
      // Preload next career path target.
      const nextRecent = [...recentRef.current.slice(-15), target.id];
      const nextRound = roundRef.current + 1;
      const nextT = pickCareerPathTarget(pool, nextRecent, `${sessionRef.current?.seed}:${nextRound}`, nextRound);
      preloadImages([nextT]);
    } else {
      playWrongSound();
      if (nextGuesses.length >= CAREER_PATH_MAX_TRIES) {
        gameOverRef.current = true;
        const nextAnswers = [...answersRef.current, currentRoundGuessesRef.current];
        answersRef.current = nextAnswers;
        const s = sessionRef.current;
        if (s && streak > (s.serverBest || 0) && !submittedRef.current) {
          persistPending(nextAnswers, streak);
          submitReplay();
        }
        streakRef.current = 0;
        setStreak(0);
      }
    }
  }, [target, guesses, streak, pool, persistPending, submitReplay]);

  const nextCareerRound = useCallback(() => {
    if (!target) return;
    const wonRound = guesses.some(g => g.id === target.id);
    if (!wonRound) {
      startSession(category);
      return;
    }
    const nextRecent = [...recentRef.current.slice(-15), target.id];
    const nextIdx = roundRef.current + 1;
    const nextT = pickCareerPathTarget(pool, nextRecent, `${sessionRef.current?.seed}:${nextIdx}`, nextIdx);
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
        busy: false, gameOver: lost, isNewBest, saving, saveFailed, saveStatus,
        submitGuess: submitCareerGuess,
        nextRound: nextCareerRound,
      },
    };
  }

  if (odd) {
    return {
      game: {
        question, streak, timeLeft, selectedId,
        feedback, gameOver, isNewBest, saving, saveFailed, saveStatus, leaderboardUrl,
        stats: { bestStreak: best }, busy: false,
        submitPick, restart, retrySave: saveFailed ? () => submitReplay() : null,
      },
    };
  }

  if (duel) {
    return {
      game: {
        question, streak, timeLeft, revealed,
        feedback, gameOver, isNewBest, saving, saveFailed, saveStatus, leaderboardUrl,
        stats: { bestStreak: best }, busy: false,
        submitGuess: submitDuelGuess, restart, retrySave: saveFailed ? () => submitReplay() : null,
      },
    };
  }

  return {
    game: {
      category, setCategory, question, streak, timeLeft, revealed,
      feedback, gameOver, isNewBest, saving, saveFailed, saveStatus, leaderboardUrl,
      stats: { bestStreak: best }, busy: false,
      submitGuess, restart, retrySave: saveFailed ? () => submitReplay() : null,
    },
  };
}
