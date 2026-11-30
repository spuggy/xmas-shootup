// Tiny synthesized sound effects (no audio files to download).

let ctx = null;
let master = null;

export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
}

function tone(type, f0, f1, dur, vol) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur);
}

function noise(dur, vol, freq) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

let noiseBuf = null;

/** One shared second of white noise, reused by every shot. */
function noiseBuffer() {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

/** A burst of filtered noise with a fast attack and exponential decay. */
function burst(t, type, freq, dur, vol, q = 0.7) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer();
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t, Math.random() * 0.5, dur + 0.05);
}

/**
 * Handgun shot: a sharp crack, a punchy low thump and a short echo.
 * volume 0..1; far 0..1 muffles distant shots (less crack, more boom).
 */
export function playShot(volume = 1, far = 0) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const v = Math.max(0.0002, volume);
  burst(t, 'highpass', 1800, 0.045, 0.9 * v * (1 - far * 0.8)); // crack
  burst(t, 'lowpass', 2600 - far * 1800, 0.16, 0.8 * v); // body
  burst(t + 0.01, 'lowpass', 500, 0.45, 0.22 * v); // room echo
  const o = ctx.createOscillator(); // thump
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(160, t);
  o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.9 * v, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + 0.18);
}

export function playHitMarker(head) {
  tone('square', head ? 1700 : 1200, head ? 1900 : 1250, 0.06, 0.15);
}

export function playHurt() {
  tone('triangle', 220, 90, 0.2, 0.4);
}

export function playKill() {
  tone('sine', 660, 990, 0.15, 0.25);
}

export function playDeath() {
  tone('sawtooth', 300, 40, 0.6, 0.3);
}

export function playBeep(high) {
  tone('sine', high ? 1320 : 660, high ? 1320 : 660, high ? 0.35 : 0.15, 0.25);
}
