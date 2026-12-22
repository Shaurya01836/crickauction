import confetti from 'canvas-confetti';

let audioCtx = null;

export function getGameAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  return audioCtx;
}

function playTone(freq, startOffset, duration, type = 'triangle', volume = 0.08) {
  try {
    const ctx = getGameAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
    gain.gain.setValueAtTime(volume, ctx.currentTime + startOffset);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + startOffset);
    osc.stop(ctx.currentTime + startOffset + duration);
  } catch {
    // Ignore audio errors when autoplay is restricted
  }
}

export function playCorrectSound() {
  playTone(523.25, 0, 0.12, 'triangle', 0.08);
  playTone(659.25, 0.08, 0.18, 'triangle', 0.09);
}

export function playTickSound(urgent = false) {
  playTone(urgent ? 880 : 660, 0, 0.045, 'sine', urgent ? 0.08 : 0.04);
}

export function playWrongSound() {
  playTone(240, 0, 0.16, 'sawtooth', 0.12);
  playTone(130.81, 0.12, 0.28, 'sawtooth', 0.14);
}

export function playVictoryFanfare() {
  playTone(523.25, 0, 0.14, 'triangle', 0.08);
  playTone(659.25, 0.09, 0.14, 'triangle', 0.09);
  playTone(783.99, 0.18, 0.18, 'triangle', 0.1);
  playTone(1046.5, 0.27, 0.42, 'triangle', 0.1);
}

export function playDefeatSound() {
  playTone(329.63, 0, 0.18, 'triangle', 0.08);
  playTone(277.18, 0.14, 0.2, 'triangle', 0.075);
  playTone(220.0, 0.28, 0.38, 'triangle', 0.07);
}

export function triggerWinConfetti() {
  try {
    if (typeof confetti === 'function') {
      confetti({ particleCount: 45, spread: 60, origin: { y: 0.7 } });
    }
  } catch {
    // Ignore confetti errors
  }
}

export function triggerRibbonCelebration(canvas) {
  try {
    if (typeof confetti !== 'function') return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const launch = canvas && typeof confetti.create === 'function'
      ? confetti.create(canvas, { resize: true, useWorker: false })
      : confetti;
    const colors = ['#6ee7b7', '#a7f3d0', '#fbbf24', '#f8fafc'];
    const end = Date.now() + 450;
    const frame = () => {
      launch({ particleCount: 5, angle: 60, spread: 58, startVelocity: 48, origin: { x: 0, y: 0.65 }, colors, scalar: 1.05 });
      launch({ particleCount: 5, angle: 120, spread: 58, startVelocity: 48, origin: { x: 1, y: 0.65 }, colors, scalar: 1.05 });
      if (Date.now() < end) requestAnimationFrame(frame);
    };
    frame();
  } catch {
    // Ignore confetti errors
  }
}

