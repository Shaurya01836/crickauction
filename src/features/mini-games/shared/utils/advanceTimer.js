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

