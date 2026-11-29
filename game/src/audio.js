// audio.js — tiny WebAudio synth for Gravity Atelier: thuds, clicks,
// spring boings and explosions, all generated, no audio files.

let ctx = null;
let muted = false;
let lastThud = 0;

function ensure() {
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export function setMuted(m) { muted = m; }
export function isMuted() { return muted; }

function tone(freq, dur, type, gain, slideTo) {
  if (muted || !ensure()) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t); osc.stop(t + dur + 0.02);
}

function noise(dur, gain, freq) {
  if (muted || !ensure()) return;
  const t = ctx.currentTime;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filt = ctx.createBiquadFilter();
  filt.type = 'lowpass'; filt.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filt).connect(g).connect(ctx.destination);
  src.start(t);
}

export function sfxClick() { tone(660, 0.06, 'triangle', 0.08, 440); }
export function sfxPlace() { tone(220, 0.09, 'sine', 0.12, 160); noise(0.05, 0.05, 900); }
export function sfxBoing() { tone(180, 0.28, 'sine', 0.16, 520); }
export function sfxWin() {
  tone(523, 0.16, 'triangle', 0.14);
  setTimeout(() => tone(659, 0.16, 'triangle', 0.14), 110);
  setTimeout(() => tone(784, 0.3, 'triangle', 0.16), 220);
}
export function sfxThud(strength) {
  const now = performance.now();
  if (now - lastThud < 70) return;
  lastThud = now;
  const s = Math.min(1, strength / 14);
  noise(0.09 + s * 0.08, 0.05 + s * 0.16, 500 + s * 500);
  tone(90 + s * 60, 0.1, 'sine', 0.05 + s * 0.12, 50);
}
export function sfxExplode() {
  noise(0.7, 0.5, 700);
  tone(120, 0.6, 'sawtooth', 0.22, 30);
}
