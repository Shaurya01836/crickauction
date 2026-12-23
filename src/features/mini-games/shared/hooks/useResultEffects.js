import { createContext, useContext, useEffect, useRef } from 'react';
import { playDefeatSound, playVictoryFanfare, triggerRibbonCelebration } from '../utils/soundEffects.js';

export const BattleResultContext = createContext(null);

export function useResultEffects(result, sound) {
  const claimResult = useContext(BattleResultContext);
  const canvas = useRef(null);
  const played = useRef(false);
  useEffect(() => {
    if (!result) {
      played.current = false;
      return;
    }
    if (claimResult ? !claimResult() : played.current) return;
    played.current = true;
    if (result === 'win') {
      if (sound) playVictoryFanfare();
      triggerRibbonCelebration(canvas.current);
    } else if (sound) {
      playDefeatSound();
    }
  }, [result, sound, claimResult]);
  return canvas;
}
