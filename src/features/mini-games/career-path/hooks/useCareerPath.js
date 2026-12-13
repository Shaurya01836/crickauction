import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CAREER_PATH_MAX_TRIES,
  buildCareerClues,
  getCareerPathPool,
  pickCareerPathTarget,
} from '../engine/careerPathEngine.js';
import { readStorageJson, writeStorageJson } from '../../shared/utils/storage.js';
import { playCorrectSound, playWrongSound, triggerWinConfetti } from '../../shared/utils/soundEffects.js';

const STORAGE_KEY = 'ca_mg_career_path_v1';

export function useCareerPath(players) {
  const pool = useMemo(() => getCareerPathPool(players), [players]);
  const [nonce, setNonce] = useState(1);
  const [store, setStore] = useState(() =>
    readStorageJson(STORAGE_KEY, { stats: { played: 0, bestStreak: 0 } })
  );

  const [target, setTarget] = useState(null);
  const [guesses, setGuesses] = useState([]);
  const [recentIds, setRecentIds] = useState([]);
  const [streak, setStreak] = useState(0);

  useEffect(() => {
    if (!pool.length) return;
    const next = pickCareerPathTarget(pool, recentIds, `cp:${nonce}:${Date.now()}:${Math.random()}`);
    setTarget(next);
    setGuesses([]);
  }, [pool, nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    writeStorageJson(STORAGE_KEY, store);
  }, [store]);

  const won = guesses.some((g) => g.id === target?.id);
  const lost = !won && guesses.length >= CAREER_PATH_MAX_TRIES;
  const isFinished = won || lost;
  const clues = useMemo(() => buildCareerClues(target), [target]);
  const revealedCluesCount = isFinished ? clues.length : Math.min(clues.length, guesses.length + 1);
  const usedPlayerIds = useMemo(() => guesses.map((g) => g.id), [guesses]);

  const submitGuess = useCallback(
    (player) => {
      if (!target || isFinished || usedPlayerIds.includes(player.id)) return;
      const nextGuesses = [...guesses, player];
      setGuesses(nextGuesses);

      if (player.id === target.id) {
        const nextStreak = streak + 1;
        setStreak(nextStreak);
        playCorrectSound();
        if (nextStreak >= 3) triggerWinConfetti();
        setStore((prev) => ({
          stats: {
            played: (prev.stats?.played || 0) + 1,
            bestStreak: Math.max(prev.stats?.bestStreak || 0, nextStreak),
          },
        }));
      } else {
        playWrongSound();
        if (nextGuesses.length >= CAREER_PATH_MAX_TRIES) {
          setStreak(0);
          setStore((prev) => ({
            stats: {
              played: (prev.stats?.played || 0) + 1,
              bestStreak: Math.max(prev.stats?.bestStreak || 0, streak),
            },
          }));
        }
      }
    },
    [target, isFinished, usedPlayerIds, guesses, streak]
  );

  const nextRound = useCallback(() => {
    if (target) setRecentIds((prev) => [...prev.slice(-15), target.id]);
    setNonce((n) => n + 1);
  }, [target]);

  return {
    pool,
    target,
    guesses,
    won,
    lost,
    isFinished,
    clues,
    revealedCluesCount,
    usedPlayerIds,
    streak,
    stats: store.stats,
    submitGuess,
    nextRound,
  };
}

