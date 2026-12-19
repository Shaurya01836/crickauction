export function warmAudioWhenIdle(prepare) {
  if (!window.requestIdleCallback) return () => {};
  const gestures = new AbortController();
  let idle;
  function schedule() {
    gestures.abort();
    idle = window.requestIdleCallback(() => {
      if (document.hidden) return;
      try {
        prepare();
      } catch {
        // Playback can retry when the browser allows audio.
      }
    });
  }
  if (window.navigator.userActivation?.hasBeenActive) schedule();
  else {
    for (const event of ['pointerdown', 'keydown', 'click']) {
      window.addEventListener(event, schedule, { signal: gestures.signal });
    }
  }
  return () => {
    gestures.abort();
    if (idle !== undefined) window.cancelIdleCallback(idle);
  };
}
