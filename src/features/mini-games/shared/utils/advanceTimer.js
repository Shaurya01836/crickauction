export const REVEAL_MS = { 'odd-one-out': 650, 'higher-or-lower': 700, 'stat-duel': 650 };

export function createAdvanceScheduler(setTimer = setTimeout, clearTimer = clearTimeout) {
  let id = null;
  const clear = () => {
    if (id !== null) {
      clearTimer(id);
      id = null;
    }
  };
  const schedule = (fn, delayMs) => {
    clear();
    id = setTimer(() => {
      id = null;
      fn();
    }, delayMs);
  };
  return { schedule, clear };
}

