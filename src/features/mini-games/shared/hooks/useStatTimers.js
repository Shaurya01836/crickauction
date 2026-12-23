import { useEffect, useEffectEvent, useState } from 'react';
import { useCountdownSound } from '../../draft/useCountdownSound.js';
import { playClickSound } from '../utils/soundEffects.js';

export function useBattleCountdown(room, duration, sound, send) {
  const [now, setNow] = useState(Date.now);
  const playing = room.phase === 'playing';
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [playing]);

  const ms = Math.max(0, Math.min(duration, room.endsAt - now));
  const left = Math.ceil(ms / 1000);
  const locked = room.locked[room.seat];
  useCountdownSound(left, duration / 1000, sound && playing && !locked);
  function pick(choice) {
    if (!playing || locked || Date.now() >= room.endsAt) return;
    if (sound) playClickSound();
    send('pick', choice);
  }
  return { left, locked, timerPct: ms / duration, pick };
}

export function useSoloCountdown(duration, active, sound, onTimeout) {
  const [deadline, setDeadline] = useState(() => Date.now() + duration);
  const [timeLeft, setTimeLeft] = useState(duration);
  const seconds = Math.ceil(timeLeft / 1000);
  useCountdownSound(seconds, duration / 1000, active && sound);

  function resetTimer() {
    setDeadline(Date.now() + duration);
    setTimeLeft(duration);
  }

  const expire = useEffectEvent(expiredDeadline => {
    if (!active || expiredDeadline !== deadline) return;
    onTimeout();
    resetTimer();
  });
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => {
      const left = deadline - Date.now();
      if (left > 0) setTimeLeft(left);
      else {
        clearInterval(id);
        expire(deadline);
      }
    }, 100);
    return () => clearInterval(id);
  }, [active, deadline]);

  return { deadline, seconds, timeLeft, resetTimer };
}
