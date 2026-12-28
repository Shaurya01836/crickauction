import { useCallback, useEffect, useRef, useState } from 'react';
import { createOddOneOutQuestion } from '../engine/oddOneOutEngine.js';
import { createAdvanceScheduler, REVEAL_MS } from '../../shared/utils/advanceTimer.js';
import { createSeededRng } from '../../shared/utils/seededRandom.js';
import { readStorageJson, writeStorageJson } from '../../shared/utils/storage.js';
import { playCorrectSound, playIntenseTickSound, playWrongSound } from '../../shared/utils/soundEffects.js';

const STORAGE_KEY = 'ca_mg_odd_one_out_v1';

export function useOddOneOut(players) {
  const [runNonce, setRunNonce] = useState(1);
  const [store, setStore] = useState(() =>
    readStorageJson(STORAGE_KEY, { stats: { played: 0, bestStreak: 0 } })
  );

  const rngRef = useRef(null);
  const schedulerRef = useRef(null);
  if (schedulerRef.current === null) schedulerRef.current = createAdvanceScheduler();
  const clearAdvanceTimer = useCallback(() => schedulerRef.current.clear(), []);

  const [question, setQuestion] = useState(null);
  const [streak, setStreak] = useState(0);
  const [recentOddIds, setRecentOddIds] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [gameOver, setGameOver] = useState(false);
  const [timeLeft, setTimeLeft] = useState(10);

  useEffect(() => {
    clearAdvanceTimer();
    if (!players.length) return undefined;
    rngRef.current = createSeededRng(`ooo:${runNonce}:${Date.now()}:${Math.random()}`);
    const q = createOddOneOutQuestion(players, [], rngRef.current);
    setQuestion(q);
    setStreak(0);
    setRecentOddIds(q ? [q.oddPlayerId] : []);
    setSelectedId(null);
    setFeedback(null);
    setGameOver(false);
    setTimeLeft(10);
    return clearAdvanceTimer;
  }, [players, runNonce, clearAdvanceTimer]);

  useEffect(() => {
    if (!question || selectedId !== null || gameOver) return undefined;
    if (timeLeft <= 0) {
      const oddName = question.options.find((p) => p.id === question.oddPlayerId)?.name || 'Unknown';
      setFeedback({ type: 'wrong', text: `Time's up! ${oddName} never played for ${question.team}.` });
      playWrongSound();
      setGameOver(true);
      setStore((prev) => ({
        stats: {
          played: (prev.stats?.played || 0) + 1,
          bestStreak: Math.max(prev.stats?.bestStreak || 0, streak),
        },
      }));
      return undefined;
    }
    if (timeLeft < 10) playIntenseTickSound(timeLeft, 10);
    const id = setTimeout(() => setTimeLeft((t) => t - 1), 1000);
    return () => clearTimeout(id);
  }, [question, selectedId, gameOver, timeLeft, streak]);

  useEffect(() => {
    writeStorageJson(STORAGE_KEY, store);
  }, [store]);

  const submitPick = useCallback(
    (playerId) => {
      if (!question || selectedId !== null || gameOver) return;
      setSelectedId(playerId);
      const isCorrect = playerId === question.oddPlayerId;

      if (isCorrect) {
        const nextStreak = streak + 1;
        setStreak(nextStreak);
        setFeedback({ type: 'correct', text: 'Correct!' });
        playCorrectSound();
        schedulerRef.current.schedule(() => {
          const rng = rngRef.current || createSeededRng(Date.now());
          const nextRecent = [...recentOddIds.slice(-14), question.oddPlayerId];
          const nextQ = createOddOneOutQuestion(players, nextRecent, rng);
          setRecentOddIds(nextRecent);
          setQuestion(nextQ);
          setSelectedId(null);
          setFeedback(null);
          setTimeLeft(10);
          setStore((prev) => ({
            stats: { ...prev.stats, bestStreak: Math.max(prev.stats?.bestStreak || 0, nextStreak) },
          }));
        }, REVEAL_MS['odd-one-out']);
      } else {
        const oddName = question.options.find((p) => p.id === question.oddPlayerId)?.name || 'Unknown';
        setFeedback({ type: 'wrong', text: `Wrong! ${oddName} never played for ${question.team}.` });
        playWrongSound();
        setGameOver(true);
        setStore((prev) => ({
          stats: {
            played: (prev.stats?.played || 0) + 1,
            bestStreak: Math.max(prev.stats?.bestStreak || 0, streak),
          },
        }));
      }
    },
    [question, selectedId, gameOver, streak, recentOddIds, players]
  );

  const restart = useCallback(() => {
    setRunNonce((n) => n + 1);
  }, []);

  return {
    question,
    streak,
    timeLeft,
    selectedId,
    feedback,
    gameOver,
    stats: store.stats,
    submitPick,
    restart,
  };
}

