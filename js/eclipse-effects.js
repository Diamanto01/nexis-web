// Violet Eclipse (紫月) – die Szene hinter der App:
// Blutmond mit Halo, vorbeiziehende Wolken, Sterne, Ruinenstadt mit Torii und Katana im Boden,
// schwingende Ketten, violetter Nebel, aufsteigende Funken, Klingen-Hiebe mit Funkenregen
// und ein Licht, das dem Mauszeiger folgt. Karten und Knöpfe leuchten dort, wo die Maus ist.
// Ohne Bewegung (Theme-Effekte aus / Animationen reduzieren) bleibt nur die ruhige Szene stehen.

const SEED = 0x5eed;
const GLOW_SEL = '.settings-card, .friend-row, .my-tag-card, .perk, .stat-card, .theme-card, .auth-card, .modal, .btn.primary, .btn.grad, .premium-hero';

let scene = null;
let fx = null;
let ctx = null;
let light = null;
let flash = null;
let raf = null;
let animated = false;
let W = 0;
let H = 0;
let DPR = 1;
let lastT = 0;
let embers = [];
let mist = [];
let slashes = [];
let sparks = [];
let nextSlash = 0;
let sprites = null;
let accentRgb = '168, 85, 247';
const ptr = { x: -2000, y: -2000, tx: -2000, ty: -2000, a: 0, ta: 0 };
const finePointer = typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches;

/** Kleiner Zufallsgenerator mit festem Startwert – Mond und Stadt sehen immer gleich aus. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexRgb(hex) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  if (Number.isNaN(n)) return '168, 85, 247';
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

// ---------------------------------------------------------------- Blutmond
function paintMoon(cv) {
  const S = 640;
  const R = S / 2;
  cv.width = S;
  cv.height = S;
  const c = cv.getContext('2d');
  const r = rng(SEED);
  c.save();
  c.beginPath();
  c.arc(R, R, R - 1, 0, Math.PI * 2);
  c.clip();

  // Licht von oben rechts: rosa-weiß → karmesin → violetter Schatten
  let g = c.createRadialGradient(R * 1.42, R * 0.52, R * 0.04, R * 1.05, R * 0.95, R * 1.15);
  g.addColorStop(0, '#fff1f6');
  g.addColorStop(0.16, '#ffc2d6');
  g.addColorStop(0.4, '#ff4f86');
  g.addColorStop(0.62, '#c0175a');
  g.addColorStop(0.82, '#5b1470');
  g.addColorStop(1, '#1d0733');
  c.fillStyle = g;
  c.fillRect(0, 0, S, S);

  // Große dunkle Ebenen (Maria)
  for (let i = 0; i < 16; i++) {
    const x = r() * S;
    const y = r() * S;
    const rad = 40 + r() * 120;
    const m = c.createRadialGradient(x, y, 0, x, y, rad);
    m.addColorStop(0, `rgba(70, 10, 84, ${0.16 + r() * 0.2})`);
    m.addColorStop(0.7, `rgba(58, 8, 74, ${0.08 + r() * 0.1})`);
    m.addColorStop(1, 'rgba(58, 8, 74, 0)');
    c.fillStyle = m;
    c.beginPath();
    c.arc(x, y, rad, 0, Math.PI * 2);
    c.fill();
  }
  // Helle Flecken
  for (let i = 0; i < 10; i++) {
    const x = R + (r() - 0.2) * R * 1.2;
    const y = R + (r() - 0.7) * R * 1.1;
    const rad = 20 + r() * 70;
    const m = c.createRadialGradient(x, y, 0, x, y, rad);
    m.addColorStop(0, `rgba(255, 220, 235, ${0.1 + r() * 0.14})`);
    m.addColorStop(1, 'rgba(255, 220, 235, 0)');
    c.fillStyle = m;
    c.beginPath();
    c.arc(x, y, rad, 0, Math.PI * 2);
    c.fill();
  }
  // Krater mit hellem Rand auf der Lichtseite
  for (let i = 0; i < 95; i++) {
    const x = r() * S;
    const y = r() * S;
    const rad = 3 + Math.pow(r(), 2.4) * 46;
    const k = c.createRadialGradient(x + rad * 0.2, y - rad * 0.2, rad * 0.1, x, y, rad);
    k.addColorStop(0, 'rgba(36, 4, 48, 0.05)');
    k.addColorStop(0.75, `rgba(36, 4, 48, ${0.22 + r() * 0.3})`);
    k.addColorStop(1, 'rgba(36, 4, 48, 0)');
    c.fillStyle = k;
    c.beginPath();
    c.arc(x, y, rad, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = `rgba(255, 214, 232, ${0.08 + r() * 0.2})`;
    c.lineWidth = Math.max(0.8, rad * 0.14);
    c.beginPath();
    c.arc(x, y, rad * 0.9, Math.PI * 0.55, Math.PI * 1.45, true);
    c.stroke();
  }
  // Feine Körnung
  const img = c.getImageData(0, 0, S, S);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * 18;
    d[i] += n;
    d[i + 1] += n * 0.6;
    d[i + 2] += n;
  }
  c.putImageData(img, 0, 0);
  // Schattenseite links: tiefes Violett
  g = c.createLinearGradient(0, S * 0.45, S, S * 0.2);
  g.addColorStop(0, 'rgba(20, 3, 40, 0.82)');
  g.addColorStop(0.28, 'rgba(60, 12, 110, 0.5)');
  g.addColorStop(0.55, 'rgba(120, 40, 200, 0.12)');
  g.addColorStop(0.75, 'rgba(90, 24, 150, 0)');
  c.fillStyle = g;
  c.fillRect(0, 0, S, S);
  // Kugel-Wirkung: Rand abdunkeln, rote Kante unten rechts
  g = c.createRadialGradient(R * 1.12, R * 0.82, R * 0.35, R, R, R);
  g.addColorStop(0, 'rgba(0, 0, 0, 0)');
  g.addColorStop(0.86, 'rgba(18, 0, 30, 0.25)');
  g.addColorStop(1, 'rgba(18, 0, 30, 0.6)');
  c.fillStyle = g;
  c.fillRect(0, 0, S, S);
  c.restore();
  c.globalCompositeOperation = 'lighter';
  c.strokeStyle = 'rgba(255, 70, 120, 0.55)';
  c.lineWidth = 3;
  c.beginPath();
  c.arc(R, R, R - 3, -Math.PI * 0.42, Math.PI * 0.38);
  c.stroke();
}

// ---------------------------------------------------------------- Stadt, Torii & Katana
function torii(cx, base, ht, wd, tilt = 0) {
  const top = base - ht;
  const pw = wd * 0.085;
  const px = wd * 0.34;
  const nukiY = top + ht * 0.25;
  const parts = [
    // Kasagi: oberer Balken mit hochgezogenen Enden
    `M${cx - wd * 0.64} ${top - 14} Q${cx} ${top + 10} ${cx + wd * 0.64} ${top - 14} L${cx + wd * 0.58} ${top + 10} Q${cx} ${top + 30} ${cx - wd * 0.58} ${top + 10} Z`,
    // Shimaki
    `M${cx - wd * 0.52} ${top + 18} L${cx + wd * 0.52} ${top + 18} L${cx + wd * 0.5} ${top + 34} L${cx - wd * 0.5} ${top + 34} Z`,
    // Gakuzuka (Mittelstrebe)
    `M${cx - wd * 0.045} ${top + 32} h${wd * 0.09} V${nukiY} h${-wd * 0.09} Z`,
    // Nuki (zweiter Balken)
    `M${cx - wd * 0.55} ${nukiY} H${cx + wd * 0.55} v${ht * 0.075} H${cx - wd * 0.55} Z`,
    // Pfosten (unten etwas breiter)
    `M${cx - px - pw * 0.5} ${top + 26} L${cx - px + pw * 0.5} ${top + 26} L${cx - px + pw * 0.75} ${base} L${cx - px - pw * 0.75} ${base} Z`,
    `M${cx + px - pw * 0.5} ${top + 26} L${cx + px + pw * 0.5} ${top + 26} L${cx + px + pw * 0.75} ${base} L${cx + px - pw * 0.75} ${base} Z`,
  ];
  return `<path transform="rotate(${tilt} ${cx} ${base})" d="${parts.join(' ')}"/>`;
}

function citySvg() {
  const r = rng(SEED + 7);
  const VW = 1600;
  const VH = 460;
  // Ferne Türme (gotische Ruinen mit Spitzen)
  let far = '';
  let windows = '';
  let x = -10;
  while (x < VW) {
    const w = 22 + r() * 54;
    const tall = r() < 0.18;
    const hgt = (tall ? 230 : 70) + r() * (tall ? 150 : 150);
    const top = VH - 40 - hgt;
    const sp = r() < 0.55 ? 16 + r() * (tall ? 90 : 40) : 0;
    let d = `M${x.toFixed(1)} ${VH} L${x.toFixed(1)} ${top.toFixed(1)}`;
    if (r() < 0.35) d += ` L${(x + w * 0.2).toFixed(1)} ${(top - 8).toFixed(1)} L${(x + w * 0.2).toFixed(1)} ${top.toFixed(1)}`;
    if (sp) d += ` L${(x + w * 0.32).toFixed(1)} ${top.toFixed(1)} L${(x + w * 0.5).toFixed(1)} ${(top - sp).toFixed(1)} L${(x + w * 0.68).toFixed(1)} ${top.toFixed(1)}`;
    if (r() < 0.3) {
      // abgebrochene Kante
      d += ` L${(x + w * 0.8).toFixed(1)} ${(top + 14).toFixed(1)} L${(x + w * 0.9).toFixed(1)} ${(top + 4).toFixed(1)}`;
    }
    d += ` L${(x + w).toFixed(1)} ${top.toFixed(1)} L${(x + w).toFixed(1)} ${VH} Z`;
    far += d;
    if (tall && sp) far += `M${(x + w * 0.5 - 0.8).toFixed(1)} ${(top - sp).toFixed(1)} v${-(20 + r() * 40).toFixed(1)} h1.6 V${(top - sp).toFixed(1)} Z`;
    // ein paar glimmende Fenster
    const nWin = Math.floor(r() * (tall ? 6 : 3));
    for (let i = 0; i < nWin; i++) {
      const wx = x + 4 + r() * (w - 10);
      const wy = top + 12 + r() * (hgt * 0.7);
      const red = r() < 0.3;
      windows += `<rect x="${wx.toFixed(1)}" y="${wy.toFixed(1)}" width="2.6" height="${(3 + r() * 3).toFixed(1)}" fill="${red ? '#ff3b6b' : '#c084fc'}" opacity="${(0.35 + r() * 0.5).toFixed(2)}"/>`;
    }
    x += w + (r() < 0.25 ? 6 + r() * 20 : 0);
  }

  // Vorderer Boden: Felsen, Schutt, Steinlaternen
  let ground = `M0 ${VH} L0 ${VH - 46}`;
  for (let gx = 0; gx <= VW; gx += 28 + r() * 40) ground += ` L${gx.toFixed(1)} ${(VH - 34 - r() * 28 - (gx > 1050 ? 14 : 0)).toFixed(1)}`;
  ground += ` L${VW} ${VH - 58} L${VW} ${VH} Z`;
  // Abgebrochene Säulen
  const pillar = (px, ph, pw) => `M${px} ${VH - 40} V${VH - 40 - ph} l${pw * 0.3} -8 l${pw * 0.25} 10 l${pw * 0.2} -14 L${px + pw} ${VH - 40 - ph + 4} V${VH - 40} Z`;
  // Steinlaterne mit violettem Licht im Inneren
  const lantern = (lx, s) => {
    const b = VH - 42;
    const body = `M${lx - 4 * s} ${b} h${8 * s} v${-22 * s} h${-8 * s} Z M${lx - 10 * s} ${b - 22 * s} h${20 * s} v${-4 * s} h${-20 * s} Z M${lx - 8 * s} ${b - 26 * s} h${3 * s} v${-14 * s} h${-3 * s} Z M${lx + 5 * s} ${b - 26 * s} h${3 * s} v${-14 * s} h${-3 * s} Z M${lx - 9 * s} ${b - 40 * s} h${18 * s} v${-2 * s} h${-18 * s} Z M${lx - 16 * s} ${b - 41 * s} L${lx} ${b - 55 * s} L${lx + 16 * s} ${b - 41 * s} Z`;
    return `<circle class="l-halo" cx="${lx}" cy="${b - 33 * s}" r="${26 * s}" fill="url(#eclLamp)"/><rect class="l-fire" x="${lx - 5 * s}" y="${b - 39 * s}" width="${10 * s}" height="${12 * s}"/><path d="${body}"/>`;
  };

  // Katana im Boden (leicht schräg), mit leuchtender Schneide
  const kx = 1010;
  const ky = VH - 44;
  const katana = `<g transform="rotate(-9 ${kx} ${ky})">
      <path class="k-blade" d="M${kx - 3} ${ky} L${kx - 3} ${ky - 150} Q${kx - 1} ${ky - 176} ${kx + 5} ${ky - 182} L${kx + 3} ${ky - 150} L${kx + 3} ${ky} Z"/>
      <path class="k-edge-glow" d="M${kx + 3} ${ky - 4} L${kx + 3} ${ky - 150} Q${kx + 3.5} ${ky - 168} ${kx + 5} ${ky - 181}" />
      <path class="k-edge" d="M${kx + 3} ${ky - 4} L${kx + 3} ${ky - 150} Q${kx + 3.5} ${ky - 168} ${kx + 5} ${ky - 181}" />
    </g>
    <g transform="rotate(-9 ${kx} ${ky})" class="k-dark">
      <rect x="${kx - 13}" y="${ky - 154}" width="26" height="5" rx="2.5"/>
      <rect x="${kx - 3.6}" y="${ky - 206}" width="7.2" height="52" rx="2"/>
      <rect x="${kx - 4.5}" y="${ky - 210}" width="9" height="5" rx="1.5"/>
    </g>`;

  return `<svg class="ecl-city" viewBox="0 0 ${VW} ${VH}" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
    <defs>
      <linearGradient id="eclFar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a1764"/><stop offset="0.6" stop-color="#22103d"/><stop offset="1" stop-color="#2a0c2c"/></linearGradient>
      <linearGradient id="eclNear" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0c0414"/><stop offset="1" stop-color="#040108"/></linearGradient>
      <radialGradient id="eclLamp"><stop offset="0" stop-color="#c084fc" stop-opacity=".55"/><stop offset="1" stop-color="#c084fc" stop-opacity="0"/></radialGradient>
    </defs>
    <g class="c-far"><path d="${far}" fill="url(#eclFar)"/>${windows}${torii(1395, VH - 40, 150, 140, 0)}</g>
    <g class="c-mid">${torii(330, VH - 38, 120, 110, -4)}${pillar(560, 70, 26)}${pillar(1470, 110, 30)}</g>
    <g class="c-near">
      <path d="${ground}" fill="url(#eclNear)"/>
      ${torii(1205, VH - 46, 270, 250, 2)}
      ${lantern(1085, 1.25)}${lantern(1330, 1)}<path d="${pillar(760, 46, 22)}"/>
    </g>
    ${katana}
  </svg>`;
}

// ---------------------------------------------------------------- Ketten
function chainSvg(links) {
  let s = '';
  for (let i = 0; i < links; i++) {
    const y = i * 17;
    s += i % 2 === 0
      ? `<ellipse cx="10" cy="${y + 9}" rx="6" ry="10.5"/>`
      : `<rect x="8.4" y="${y + 1}" width="3.2" height="17" rx="1.6"/>`;
  }
  const end = links * 17;
  s += `<circle cx="10" cy="${end + 14}" r="12"/>`;
  return `<svg viewBox="0 0 20 ${end + 30}" width="20" height="${end + 30}">${s}</svg>`;
}

// ---------------------------------------------------------------- Sterne
function starShadows() {
  const r = rng(SEED + 99);
  const out = [];
  for (let i = 0; i < 70; i++) {
    const x = Math.round(r() * 2400);
    const y = Math.round(r() * 700);
    const a = (0.25 + r() * 0.6).toFixed(2);
    const col = r() < 0.25 ? `rgba(233, 213, 255, ${a})` : `rgba(255, 255, 255, ${a})`;
    out.push(`${x}px ${y}px 0 ${r() < 0.12 ? 1 : 0}px ${col}`);
  }
  return out;
}

// ---------------------------------------------------------------- Szene aufbauen
function buildScene() {
  scene = document.createElement('div');
  scene.id = 'ecl-scene';
  scene.setAttribute('aria-hidden', 'true');
  const stars = starShadows();
  const third = Math.ceil(stars.length / 3);
  scene.innerHTML = `
    <div class="ecl-stars s1" style="box-shadow:${stars.slice(0, third).join(',')}"></div>
    <div class="ecl-stars s2" style="box-shadow:${stars.slice(third, third * 2).join(',')}"></div>
    <div class="ecl-stars s3" style="box-shadow:${stars.slice(third * 2).join(',')}"></div>
    <div class="ecl-moon-wrap"><div class="ecl-halo"></div><canvas class="ecl-moon"></canvas><div class="ecl-moon-rim"></div></div>
    <div class="ecl-clouds"><i class="c1"></i><i class="c2"></i><i class="c3"></i><i class="c4"></i></div>
    <div class="ecl-horizon"></div>
    ${citySvg()}
    <div class="ecl-chain ch1">${chainSvg(16)}</div>
    <div class="ecl-chain ch2">${chainSvg(9)}</div>
    <div class="ecl-chain ch3">${chainSvg(23)}</div>
    <div class="ecl-light"></div>
    <canvas class="ecl-fx"></canvas>
    <div class="ecl-flash"></div>
    <div class="ecl-vignette"></div>`;
  document.body.prepend(scene);
  paintMoon(scene.querySelector('.ecl-moon'));
  fx = scene.querySelector('.ecl-fx');
  light = scene.querySelector('.ecl-light');
  flash = scene.querySelector('.ecl-flash');
  window.addEventListener('pointermove', onPointer, { passive: true });
  document.addEventListener('pointerleave', onLeave);
  window.addEventListener('blur', onLeave);
}

// ---------------------------------------------------------------- Maus: Licht & leuchtende Kanten
function onPointer(e) {
  ptr.tx = e.clientX;
  ptr.ty = e.clientY;
  ptr.ta = 1;
  if (ptr.x < -1000) { ptr.x = ptr.tx; ptr.y = ptr.ty; }
  const el = e.target?.closest?.(GLOW_SEL);
  if (el) {
    const b = el.getBoundingClientRect();
    el.style.setProperty('--gx', `${(e.clientX - b.left).toFixed(0)}px`);
    el.style.setProperty('--gy', `${(e.clientY - b.top).toFixed(0)}px`);
  }
}
function onLeave() { ptr.ta = 0; }

// ---------------------------------------------------------------- Partikel
function sprite(rgb, size, core = true) {
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  if (core) {
    g.addColorStop(0, 'rgba(255, 255, 255, 1)');
    g.addColorStop(0.1, `rgba(${rgb}, 1)`);
    g.addColorStop(0.35, `rgba(${rgb}, .32)`);
  } else {
    g.addColorStop(0, `rgba(${rgb}, .6)`);
    g.addColorStop(0.45, `rgba(${rgb}, .2)`);
  }
  g.addColorStop(1, `rgba(${rgb}, 0)`);
  c.fillStyle = g;
  c.fillRect(0, 0, size, size);
  return cv;
}

function makeSprites() {
  sprites = {
    embers: [
      sprite(accentRgb, 64), sprite(accentRgb, 64), sprite('216, 180, 254', 64),
      sprite('232, 121, 249', 64), sprite('255, 59, 107', 64),
    ],
    mist: [sprite('109, 40, 217', 256, false), sprite('147, 51, 234', 256, false), sprite('190, 24, 93', 256, false)],
  };
}

function resize() {
  if (!fx) return;
  DPR = Math.min(window.devicePixelRatio || 1, 1.5);
  W = window.innerWidth;
  H = window.innerHeight;
  fx.width = Math.round(W * DPR);
  fx.height = Math.round(H * DPR);
  ctx = fx.getContext('2d');
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}

function newEmber(init) {
  const bottom = Math.random() < 0.78;
  const life = 260 + Math.random() * 520;
  return {
    x: Math.random() * W,
    y: bottom ? H + Math.random() * 30 : Math.random() * H,
    vx: (Math.random() - 0.5) * 0.25,
    vy: 0.35 + Math.random() * 0.95,
    s: 0.5 + Math.pow(Math.random(), 2) * 2.4,
    t: Math.random() * 100,
    f: 0.01 + Math.random() * 0.03,
    amp: 0.2 + Math.random() * 0.6,
    fl: 0.08 + Math.random() * 0.25,
    age: init ? Math.random() * life : 0,
    life,
    k: Math.random() < 0.55 ? (Math.random() < 0.5 ? 0 : 1) : Math.random() < 0.5 ? 2 : Math.random() < 0.6 ? 3 : 4,
  };
}

function newMist(i, n) {
  return {
    x: (i / n) * W * 1.3 - W * 0.15 + Math.random() * 120,
    y: H * (0.45 + Math.random() * 0.55),
    r: 220 + Math.random() * 300,
    vx: (Math.random() < 0.5 ? -1 : 1) * (0.06 + Math.random() * 0.14),
    a: 0.05 + Math.random() * 0.07,
    p: Math.random() * Math.PI * 2,
    k: i % 3,
  };
}

// ---------------------------------------------------------------- Klingen-Hieb
function spawnSlash(now) {
  const len = Math.min(W * 0.75, 1100) * (0.55 + Math.random() * 0.45);
  const cx = W * (0.35 + Math.random() * 0.45);
  const cy = H * (0.2 + Math.random() * 0.5);
  let ang = (0.18 + Math.random() * 0.42) * (Math.random() < 0.5 ? -1 : 1);
  if (Math.random() < 0.5) ang += Math.PI;
  const dx = Math.cos(ang) * len * 0.5;
  const dy = Math.sin(ang) * len * 0.5;
  const bend = len * (0.08 + Math.random() * 0.1) * (Math.random() < 0.5 ? -1 : 1);
  const s = {
    x0: cx - dx, y0: cy - dy, x1: cx + dx, y1: cy + dy,
    qx: cx - Math.sin(ang) * bend, qy: cy + Math.cos(ang) * bend,
    born: now,
  };
  slashes.push(s);
  // Funkenregen entlang der Klinge
  const mobile = W < 760;
  for (let i = 0; i < (mobile ? 16 : 30); i++) {
    const t = Math.random();
    const p = qPoint(s, t);
    const nx = -Math.sin(ang);
    const ny = Math.cos(ang);
    const side = Math.random() < 0.5 ? -1 : 1;
    const sp = 1.5 + Math.random() * 5.5;
    sparks.push({
      x: p.x, y: p.y, px: p.x, py: p.y,
      vx: nx * side * sp + Math.cos(ang) * (Math.random() - 0.3) * 3,
      vy: ny * side * sp + Math.sin(ang) * (Math.random() - 0.3) * 3,
      age: -Math.floor(t * 10), life: 26 + Math.random() * 40,
      hot: Math.random() < 0.35,
    });
  }
  // kurzer Lichtblitz an der Stelle
  if (flash) {
    flash.style.setProperty('--fx', `${cx.toFixed(0)}px`);
    flash.style.setProperty('--fy', `${cy.toFixed(0)}px`);
    flash.classList.remove('go');
    void flash.offsetWidth;
    flash.classList.add('go');
  }
}

function qPoint(s, t) {
  const u = 1 - t;
  return { x: u * u * s.x0 + 2 * u * t * s.qx + t * t * s.x1, y: u * u * s.y0 + 2 * u * t * s.qy + t * t * s.y1 };
}

const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeIn = (t) => t * t * t;

function drawSlash(s, now) {
  const age = now - s.born;
  const head = easeOut(Math.min(1, age / 170));
  const tail = age > 90 ? easeIn(Math.min(1, (age - 90) / 520)) * 0.98 : 0;
  const alpha = age < 380 ? 1 : Math.max(0, 1 - (age - 380) / 420);
  if (alpha <= 0 || head - tail < 0.002) return age < 1200;
  const SEG = 28;
  const pts = [];
  for (let i = 0; i <= SEG; i++) pts.push(qPoint(s, tail + (head - tail) * (i / SEG)));
  const passes = [
    [26, `rgba(${accentRgb}, ${0.1 * alpha})`],
    [11, `rgba(${accentRgb}, ${0.32 * alpha})`],
    [4.5, `rgba(232, 180, 255, ${0.7 * alpha})`],
    [1.6, `rgba(255, 248, 255, ${alpha})`],
  ];
  ctx.lineCap = 'round';
  for (const [lw, col] of passes) {
    ctx.strokeStyle = col;
    for (let i = 0; i < SEG; i++) {
      const u = (i + 0.5) / SEG;
      // spitz zulaufend: vorne dünn, in der Mitte am breitesten
      const taper = Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.05)), 0.8);
      ctx.lineWidth = Math.max(0.3, lw * taper);
      ctx.beginPath();
      ctx.moveTo(pts[i].x, pts[i].y);
      ctx.lineTo(pts[i + 1].x, pts[i + 1].y);
      ctx.stroke();
    }
  }
  return true;
}

// ---------------------------------------------------------------- Schleife
function frame(t) {
  raf = requestAnimationFrame(frame);
  if (document.hidden || !ctx) { lastT = t; return; }
  const dt = Math.min(3, (t - lastT || 16) / 16.67);
  lastT = t;

  // Licht folgt der Maus (weich nachgezogen)
  if (light && finePointer) {
    ptr.x += (ptr.tx - ptr.x) * Math.min(1, 0.14 * dt);
    ptr.y += (ptr.ty - ptr.y) * Math.min(1, 0.14 * dt);
    ptr.a += (ptr.ta - ptr.a) * Math.min(1, 0.06 * dt);
    light.style.transform = `translate3d(${(ptr.x - 380).toFixed(1)}px, ${(ptr.y - 380).toFixed(1)}px, 0)`;
    light.style.opacity = ptr.a.toFixed(3);
  }

  ctx.clearRect(0, 0, W, H);

  // Nebel
  ctx.globalCompositeOperation = 'screen';
  for (const m of mist) {
    m.x += m.vx * dt;
    m.p += 0.004 * dt;
    if (m.x - m.r > W + 40) m.x = -m.r;
    if (m.x + m.r < -40) m.x = W + m.r;
    ctx.globalAlpha = m.a * (0.75 + 0.25 * Math.sin(m.p));
    const rr = m.r * (1 + 0.06 * Math.sin(m.p * 1.3));
    ctx.drawImage(sprites.mist[m.k], m.x - rr, m.y - rr * 0.6, rr * 2, rr * 1.2);
  }

  // Funken / Glut
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < embers.length; i++) {
    const e = embers[i];
    e.age += dt;
    e.y -= e.vy * dt;
    e.x += (e.vx + Math.sin(e.t + e.age * e.f) * e.amp) * dt;
    const k = e.age / e.life;
    if (k >= 1 || e.y < -20) { embers[i] = newEmber(false); continue; }
    const fade = k < 0.12 ? k / 0.12 : k > 0.65 ? 1 - (k - 0.65) / 0.35 : 1;
    const flick = 0.65 + 0.35 * Math.sin(e.age * e.fl + e.t);
    ctx.globalAlpha = Math.max(0, fade * flick);
    const sz = e.s * 9;
    ctx.drawImage(sprites.embers[e.k], e.x - sz / 2, e.y - sz / 2, sz, sz);
  }

  // Klingen-Hiebe
  if (t >= nextSlash) {
    spawnSlash(t);
    nextSlash = t + 9000 + Math.random() * 11000;
  }
  ctx.globalAlpha = 1;
  slashes = slashes.filter((s) => drawSlash(s, t));

  // Funkenregen
  for (const s of sparks) {
    s.age += dt;
    if (s.age < 0) continue;
    s.px = s.x;
    s.py = s.y;
    s.vx *= Math.pow(0.95, dt);
    s.vy = s.vy * Math.pow(0.95, dt) + 0.06 * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    const a = Math.max(0, 1 - s.age / s.life);
    ctx.globalAlpha = a;
    ctx.strokeStyle = s.hot ? 'rgba(255, 244, 255, 1)' : `rgba(${accentRgb}, 1)`;
    ctx.lineWidth = s.hot ? 1.6 : 1.2;
    ctx.beginPath();
    ctx.moveTo(s.px - s.vx * 1.5, s.py - s.vy * 1.5);
    ctx.lineTo(s.x, s.y);
    ctx.stroke();
    if (s.hot && a > 0.3) {
      ctx.globalAlpha = a * 0.6;
      ctx.drawImage(sprites.embers[2], s.x - 5, s.y - 5, 10, 10);
    }
  }
  sparks = sparks.filter((s) => s.age < s.life);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

function startLoop() {
  if (raf || !fx) return;
  resize();
  makeSprites();
  const mobile = W < 760;
  embers = Array.from({ length: mobile ? 24 : 56 }, () => newEmber(true));
  const nm = mobile ? 4 : 8;
  mist = Array.from({ length: nm }, (_, i) => newMist(i, nm));
  slashes = [];
  sparks = [];
  nextSlash = performance.now() + 1400;
  window.addEventListener('resize', resize);
  raf = requestAnimationFrame(frame);
}

function stopLoop() {
  cancelAnimationFrame(raf);
  raf = null;
  window.removeEventListener('resize', resize);
  ctx?.clearRect(0, 0, W, H);
  embers = [];
  mist = [];
  slashes = [];
  sparks = [];
  if (light) light.style.opacity = '0';
}

// ---------------------------------------------------------------- An/Aus
/** Szene zeigen. animate=false → nur Mond & Stadt, ohne Bewegung. */
export function mountEclipse({ animate = true, accent = '#a855f7' } = {}) {
  const rgb = hexRgb(accent);
  const colorChanged = rgb !== accentRgb;
  accentRgb = rgb;
  if (!scene) buildScene();
  scene.classList.toggle('still', !animate);
  if (animate && !animated) startLoop();
  else if (!animate && animated) stopLoop();
  else if (animate && colorChanged) makeSprites();
  animated = animate;
}

export function unmountEclipse() {
  if (!scene) return;
  stopLoop();
  window.removeEventListener('pointermove', onPointer);
  document.removeEventListener('pointerleave', onLeave);
  window.removeEventListener('blur', onLeave);
  scene.remove();
  scene = null;
  fx = null;
  ctx = null;
  light = null;
  flash = null;
  animated = false;
}
