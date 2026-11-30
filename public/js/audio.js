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

/** Blaster shot; volume 0..1 (quieter for distant players). */
export function playShot(volume = 1) {
  tone('sawtooth', 1100, 140, 0.13, 0.25 * volume);
  noise(0.08, 0.3 * volume, 2000);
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
