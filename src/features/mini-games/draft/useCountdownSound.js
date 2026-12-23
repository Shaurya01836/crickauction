import { useEffect, useRef } from 'react';
import { playIntenseTickSound } from '../shared/utils/soundEffects.js';

export function useCountdownSound(seconds, duration, enabled) {
  const previous = useRef(duration);
  useEffect(() => {
    if (enabled && seconds > 0 && seconds < previous.current) {
      playIntenseTickSound(seconds, duration);
    }
    previous.current = seconds;
  }, [seconds, duration, enabled]);
}
