// Alle Töne werden live mit der Web-Audio-API erzeugt – keine Audiodateien nötig.
import { state } from './state.js';

let ctx = null;
function ac() {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function tone(freq, start, dur, { type = 'sine', gain = 0.12, to = null } = {}) {
  const c = ac();
  gain *= Math.max(0, Math.min(100, state.prefs.volume ?? 80)) / 80;
  if (gain <= 0.0001) return;
  const t0 = c.currentTime + start;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

const enabled = () => state.prefs.sounds !== false;

export const SOUND_STYLES = [
  { id: 'classic', name: 'Klassisch' },
  { id: 'pop', name: 'Pop' },
  { id: 'bell', name: 'Glocke' },
  { id: 'bubble', name: 'Blubb' },
];

export function message(style = state.prefs.soundStyle) {
  if (!enabled()) return;
  if (style === 'pop') {
    tone(520, 0, 0.09, { gain: 0.12, type: 'triangle', to: 900 });
  } else if (style === 'bell') {
    tone(1568, 0, 0.6, { gain: 0.07 });
    tone(2093, 0.02, 0.5, { gain: 0.04 });
  } else if (style === 'bubble') {
    tone(300, 0, 0.12, { gain: 0.12, to: 700 });
    tone(450, 0.1, 0.12, { gain: 0.1, to: 1000 });
  } else {
    tone(988, 0, 0.13, { gain: 0.09 });
    tone(1319, 0.07, 0.22, { gain: 0.08 });
  }
}

export function request() {
  if (!enabled()) return;
  tone(660, 0, 0.12, { gain: 0.08 });
  tone(880, 0.09, 0.12, { gain: 0.08 });
  tone(1175, 0.18, 0.25, { gain: 0.07 });
}

export function sent() {
  if (!enabled()) return;
  tone(700, 0, 0.06, { gain: 0.03, to: 1000 });
}

export function join() {
  if (!enabled()) return;
  tone(523, 0, 0.14, { gain: 0.1 });
  tone(784, 0.11, 0.22, { gain: 0.1 });
}

export function leave() {
  if (!enabled()) return;
  tone(784, 0, 0.14, { gain: 0.1 });
  tone(440, 0.11, 0.25, { gain: 0.1 });
}

export function toggle(on) {
  if (!enabled()) return;
  tone(on ? 880 : 520, 0, 0.07, { gain: 0.06, type: 'triangle' });
}

let ringTimer = null;
export function startRing() {
  stopRing();
  const pattern = () => {
    [0, 0.18, 0.36].forEach((t, i) => tone([784, 988, 1175][i], t, 0.3, { gain: 0.11, type: 'triangle' }));
    [0.9, 1.08, 1.26].forEach((t, i) => tone([784, 988, 1175][i], t, 0.3, { gain: 0.11, type: 'triangle' }));
  };
  pattern();
  ringTimer = setInterval(pattern, 3000);
}
export function stopRing() { clearInterval(ringTimer); ringTimer = null; }

let backTimer = null;
export function startRingback() {
  stopRingback();
  const pattern = () => { tone(440, 0, 1.1, { gain: 0.04 }); tone(480, 0, 1.1, { gain: 0.04 }); };
  pattern();
  backTimer = setInterval(pattern, 3200);
}
export function stopRingback() { clearInterval(backTimer); backTimer = null; }
