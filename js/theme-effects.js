// Theme-Effekte (aus Spirit Notes übernommen): Uhr-Motiv im Hintergrund + fallende Blütenblätter.
// Läuft nur bei Themes mit Effekten (z. B. Crimson Clock) und nicht bei „Animationen reduzieren“.

let motifEl = null;
let canvas = null;
let clockTimer = null;
let raf = null;
let parts = [];
let ctx = null;
let w = 0;
let h = 0;
let last = 0;
let colors = { a: '#e11d48', a3: '#ff6b8b' };

// ---------------------------------------------------------------- Uhr-Motiv
function ring(r, n, len, sw) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const x1 = 500 + Math.sin(a) * r;
    const y1 = 500 - Math.cos(a) * r;
    const x2 = 500 + Math.sin(a) * (r - len);
    const y2 = 500 - Math.cos(a) * (r - len);
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke-width="${sw}"/>`;
  }).join('');
}

function clockSvg() {
  const roman = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  const nums = roman.map((r, i) => {
    const a = (i / 12) * Math.PI * 2;
    return `<text x="${(500 + Math.sin(a) * 335).toFixed(1)}" y="${(500 - Math.cos(a) * 335 + 18).toFixed(1)}" text-anchor="middle">${r}</text>`;
  }).join('');
  return `<svg viewBox="0 0 1000 1000" class="motif-svg" aria-hidden="true"><g class="m-stroke">
    <circle cx="500" cy="500" r="470" stroke-width="2"/><circle cx="500" cy="500" r="455" stroke-width="1" stroke-dasharray="2 10"/>
    <circle cx="500" cy="500" r="400" stroke-width="3"/>${ring(400, 60, 14, 1.5)}${ring(400, 12, 34, 4)}
    <circle cx="500" cy="500" r="270" stroke-width="1"/><circle cx="500" cy="500" r="250" stroke-width="1" stroke-dasharray="1 6"/>
    <g class="m-spin">${ring(200, 24, 18, 1)}<circle cx="500" cy="500" r="200" stroke-width="1"/></g>
    </g><g class="m-num">${nums}</g>
    <g class="m-hands"><line data-hand="h" x1="500" y1="520" x2="500" y2="330" stroke-width="10"/><line data-hand="m" x1="500" y1="530" x2="500" y2="230" stroke-width="6"/><line data-hand="s" x1="500" y1="560" x2="500" y2="170" stroke-width="2"/><circle cx="500" cy="500" r="16"/></g></svg>`;
}

function tickClock() {
  if (!motifEl) return;
  const d = new Date();
  const s = d.getSeconds();
  const m = d.getMinutes() + s / 60;
  const hr = (d.getHours() % 12) + m / 60;
  const set = (k, deg) => motifEl.querySelector(`[data-hand="${k}"]`)?.setAttribute('transform', `rotate(${deg} 500 500)`);
  set('h', hr * 30);
  set('m', m * 6);
  set('s', s * 6);
}

// ---------------------------------------------------------------- Blütenblätter
function resize() {
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  w = window.innerWidth;
  h = window.innerHeight;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function spawn(init) {
  return {
    x: Math.random() * w,
    y: init ? Math.random() * h : -20,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.04,
    s: 0.6 + Math.random() * 0.9,
    life: Math.random() * Math.PI * 2,
    vy: 0.25 + Math.random() * 0.55,
    vx: (Math.random() - 0.3) * 0.5,
  };
}

function drawPetal(p) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.r);
  ctx.scale(p.s, p.s * (0.6 + 0.4 * Math.abs(Math.sin(p.life))));
  const g = ctx.createLinearGradient(-6, -8, 6, 8);
  g.addColorStop(0, colors.a);
  g.addColorStop(1, colors.a3);
  ctx.fillStyle = g;
  ctx.globalAlpha = 0.75;
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.bezierCurveTo(8, -7, 8, 5, 0, 9);
  ctx.bezierCurveTo(-8, 5, -8, -7, 0, -9);
  ctx.fill();
  ctx.restore();
}

function frame(t) {
  raf = requestAnimationFrame(frame);
  if (document.hidden || !ctx) return;
  const dt = Math.min(50, t - last || 16) / 16;
  last = t;
  ctx.clearRect(0, 0, w, h);
  for (const p of parts) {
    p.life += 0.02 * dt;
    p.r += p.vr * dt;
    p.x += (p.vx + Math.sin(p.life) * 0.4) * dt;
    p.y += p.vy * dt;
    drawPetal(p);
    if (p.y > h + 30 || p.x < -60 || p.x > w * 1.3) Object.assign(p, spawn(false));
  }
}

// ---------------------------------------------------------------- An/Aus
export function startThemeEffects({ accent = '#e11d48', accent3 = '#ff6b8b' } = {}) {
  colors = { a: accent, a3: accent3 };
  if (!motifEl) {
    motifEl = document.createElement('div');
    motifEl.id = 'bg-motif';
    motifEl.innerHTML = clockSvg();
    document.body.prepend(motifEl);
    tickClock();
    clockTimer = setInterval(tickClock, 1000);
  }
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'bg-particles';
    document.body.prepend(canvas);
    resize();
    window.addEventListener('resize', resize);
    const mobile = window.innerWidth < 760;
    parts = Array.from({ length: mobile ? 13 : 26 }, () => spawn(true));
    raf = requestAnimationFrame(frame);
  }
}

export function stopThemeEffects() {
  clearInterval(clockTimer);
  clockTimer = null;
  cancelAnimationFrame(raf);
  raf = null;
  window.removeEventListener('resize', resize);
  motifEl?.remove();
  canvas?.remove();
  motifEl = null;
  canvas = null;
  ctx = null;
  parts = [];
}
