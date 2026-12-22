import confetti from 'canvas-confetti';

let audioCtx = null;
const buffers = new Map();
const loading = new Map();

export function getGameAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  return audioCtx;
}

function loadSample(name) {
  if (buffers.has(name)) return Promise.resolve(buffers.get(name));
  if (loading.has(name)) return loading.get(name);
  const ctx = getGameAudioContext();
  if (!ctx || typeof fetch !== 'function') return Promise.resolve(null);
  const promise = fetch(`/sfx/${name}.wav`)
    .then(r => (r.ok ? r.arrayBuffer() : null))
    .then(ab => (ab ? ctx.decodeAudioData(ab) : null))
    .then(buf => { if (buf) buffers.set(name, buf); return buf; })
    .catch(() => null);
  loading.set(name, promise);
  return promise;
}

function playSample(name, { offset = 0, rate = 1, volume = 0.35 } = {}) {
  try {
    const ctx = getGameAudioContext();
    if (!ctx) return false;
    const buf = buffers.get(name);
    if (!buf) {
      loadSample(name);
      return false;
    }
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    src.buffer = buf;
    src.playbackRate.value = rate;
    gain.gain.value = volume;
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start(ctx.currentTime + offset);
    return true;
  } catch {
    return false;
  }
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

export function playClickSound() {
  if (!playSample('click', { volume: 0.4 })) {
    playTone(620, 0, 0.04, 'sine', 0.04);
  }
}

export function playCorrectSound() {
  playTone(523.25, 0, 0.12, 'triangle', 0.08);
  playTone(659.25, 0.08, 0.18, 'triangle', 0.09);
}

export function playTickSound(urgent = false) {
  if (!playSample('tick', { rate: urgent ? 1.3 : 1, volume: urgent ? 0.55 : 0.35 })) {
    playTone(urgent ? 880 : 660, 0, 0.045, 'sine', urgent ? 0.08 : 0.04);
  }
}

// Crisp mechanical click burst + pitched body — sounds like a real quiz-show stopwatch.
function playClockClick(offset, freq, volume) {
  try {
    const ctx = getGameAudioContext();
    if (!ctx) return;
    const t = ctx.currentTime + offset;
    // Short filtered noise transient for the wooden/metal "tick" snap
    const len = Math.floor(ctx.sampleRate * 0.014);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq * 2.2;
    filter.Q.value = 3.2;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(volume * 1.4, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.014);
    noise.connect(filter).connect(nGain).connect(ctx.destination);
    noise.start(t);
    // Warm resonant body tone
    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.7, t + 0.035);
    oGain.gain.setValueAtTime(volume, t);
    oGain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    osc.connect(oGain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.05);
  } catch {
    // Ignore audio errors when autoplay is restricted
  }
}

// Escalating quiz-show tension: rising heartbeat + drone swell + accelerating tick-tock.
export function playIntenseTickSound(secondsLeft, totalSeconds = 12) {
  if (secondsLeft <= 0) return;
  const urgency = Math.max(0, Math.min(1, 1 - secondsLeft / Math.max(1, totalSeconds)));
  const isTock = secondsLeft % 2 === 0;
  const pitch = 580 + urgency * 540 + (isTock ? -70 : 70);

  if (secondsLeft === 1) {
    // Full red-alert climax: heavy thump + rapid 4-beat sprint + high tension swell
    playTone(55, 0, 0.22, 'sawtooth', 0.08);
    playTone(110, 0, 0.16, 'sine', 0.22);
    playTone(110, 0.5, 0.16, 'sine', 0.24);
    for (let i = 0; i < 4; i++) {
      playClockClick(i * 0.23, 1280 + i * 110, 0.2 + i * 0.02);
    }
    playTone(440, 0, 0.9, 'sawtooth', 0.045);
  } else if (secondsLeft <= 3) {
    // Intense double heartbeat + accelerating tick-tock + rising low hum
    playTone(62 + (3 - secondsLeft) * 10, 0, 0.18, 'sawtooth', 0.055 + (3 - secondsLeft) * 0.015);
    playTone(92 + (3 - secondsLeft) * 12, 0, 0.14, 'sine', 0.18);
    playClockClick(0, pitch + 140, 0.18);
    playClockClick(0.33, pitch + 200, 0.15);
    playClockClick(0.66, pitch + 260, 0.16);
  } else if (secondsLeft <= 5) {
    // Tension builds: bass heartbeat + sharp double tick
    playTone(76, 0, 0.15, 'sine', 0.14);
    playTone(58, 0, 0.22, 'triangle', 0.08);
    playClockClick(0, pitch + 60, 0.14);
    playClockClick(0.5, pitch - 40, 0.11);
  } else {
    // Early/mid: steady subtle pulse getting slightly brighter each second
    playTone(52 + urgency * 18, 0, 0.12, 'sine', 0.05 + urgency * 0.06);
    playClockClick(0, pitch, 0.07 + urgency * 0.06);
  }
}

export function playWrongSound() {
  playTone(240, 0, 0.16, 'sawtooth', 0.12);
  playTone(130.81, 0.12, 0.28, 'sawtooth', 0.14);
}

export function playVictoryFanfare() {
  if (!playSample('win', { volume: 0.55 })) {
    playTone(523.25, 0, 0.14, 'triangle', 0.08);
    playTone(659.25, 0.09, 0.14, 'triangle', 0.09);
    playTone(783.99, 0.18, 0.18, 'triangle', 0.1);
    playTone(1046.5, 0.27, 0.42, 'triangle', 0.1);
  }
}

export function playDefeatSound() {
  if (!playSample('lose', { volume: 0.5 })) {
    playTone(329.63, 0, 0.18, 'triangle', 0.08);
    playTone(277.18, 0.14, 0.2, 'triangle', 0.075);
    playTone(220.0, 0.28, 0.38, 'triangle', 0.07);
  }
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
