// Darstellung: Theme, App-Farbe, Schriftgröße, Dichte, Chat-Hintergrund, Avatar-Form, Animationen.
import { api } from './api.js';
import { state, isWeb, isPremiumMe } from './state.js';
import { startThemeEffects, stopThemeEffects } from './theme-effects.js';
import { mountEclipse, unmountEclipse } from './eclipse-effects.js';

export const THEMES = [
  { id: 'dark', name: 'Dunkel', colors: ['#08090d', '#13151d', '#7c5cff'] },
  {
    id: 'crimson', name: 'Crimson Clock', jp: '時の紅', colors: ['#0a0608', '#1f0e14', '#e11d48'],
    accent: '#e11d48', accent2: '#d4af37', accent3: '#ff6b8b', effects: true, premium: true,
  },
  {
    id: 'eclipse', name: 'Violet Eclipse', jp: '紫月', colors: ['#05020a', '#150b23', '#a855f7'],
    accent: '#a855f7', accent2: '#ff2e63', accent3: '#e879f9', effects: true, premium: true,
  },
  { id: 'midnight', name: 'Mitternacht (OLED)', colors: ['#000000', '#0a0a0d', '#7c5cff'] },
  { id: 'nebula', name: 'Nebula', colors: ['#0c0718', '#1a1030', '#c084fc'] },
  { id: 'ocean', name: 'Ozean', colors: ['#04121a', '#0b2230', '#22d3ee'] },
  { id: 'forest', name: 'Wald', colors: ['#06120c', '#0d1f16', '#34d399'] },
  { id: 'light', name: 'Hell', colors: ['#e9ebf1', '#ffffff', '#6d4cf0'] },
];

export const UI_ACCENTS = ['#7c5cff', '#6366f1', '#3b82f6', '#22d3ee', '#14b8a6', '#22c55e', '#eab308', '#f97316', '#ef4444', '#ec4899', '#a855f7'];

const TITLEBAR = {
  dark: ['#08090d', '#9a9eb6'], midnight: ['#000000', '#9a9eb6'], nebula: ['#0c0718', '#b9a8e6'],
  ocean: ['#04121a', '#9ac3d4'], forest: ['#06120c', '#9cc9b0'], light: ['#e9ebf1', '#3a3f55'],
  crimson: ['#0d0709', '#e9cf7c'],
  eclipse: ['#07030d', '#c4a5ff'],
};

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function shade(hex, f) {
  const [r, g, b] = hexToRgb(hex).map((v) => Math.max(0, Math.min(255, Math.round(v * f))));
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

let lastTheme = null;

export function applyAppearance() {
  const p = state.prefs;
  const root = document.documentElement;
  // Premium-Themes nur mit Premium (vor dem Login darf das zuletzt genutzte bleiben)
  const wanted = THEMES.find((t) => t.id === p.theme);
  root.dataset.theme = wanted?.premium && state.me && !isPremiumMe() ? 'dark' : (p.theme || 'dark');
  root.dataset.density = p.density || 'cozy';
  root.dataset.chatbg = p.chatBg || 'none';
  root.dataset.avatarShape = p.avatarShape || 'circle';
  root.classList.toggle('reduce-motion', !!p.reduceMotion);
  root.classList.toggle('web', isWeb);

  const theme = THEMES.find((t) => t.id === root.dataset.theme) || THEMES[0];
  const accent = /^#[0-9a-f]{6}$/i.test(p.uiAccent || '') ? p.uiAccent : '#7c5cff';
  const second = theme.accent2 || '#22d3ee';
  const [r, g, b] = hexToRgb(accent);
  root.style.setProperty('--accent', accent);
  root.style.setProperty('--accent-2', second);
  root.style.setProperty('--accent-hover', shade(accent, 0.86));
  root.style.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, .16)`);
  root.style.setProperty('--accent-rgb', `${r}, ${g}, ${b}`);
  root.style.setProperty('--accent-grad', `linear-gradient(135deg, ${shade(accent, 1.25)} 0%, ${accent} 48%, ${second} 100%)`);
  root.style.setProperty('--chat-font', `${Math.max(12, Math.min(20, Number(p.fontSize) || 15))}px`);

  const motion = !p.reduceMotion && p.themeEffects !== false;
  if (theme.id === 'eclipse') {
    // Violet Eclipse: Mond & Stadt immer, Bewegung (Funken, Nebel, Hiebe) nur wenn erlaubt
    stopThemeEffects();
    mountEclipse({ animate: motion, accent });
  } else {
    unmountEclipse();
    if (theme.effects && motion) startThemeEffects({ accent, accent3: theme.accent3 || accent });
    else stopThemeEffects();
  }

  if (!isWeb && lastTheme !== root.dataset.theme) {
    lastTheme = root.dataset.theme;
    const [color, symbolColor] = TITLEBAR[lastTheme] || TITLEBAR.dark;
    api('win.theme', { color, symbolColor }).catch(() => {});
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', (TITLEBAR[root.dataset.theme] || TITLEBAR.dark)[0]);
}

/** Vor dem Login: Standard-Darstellung (oder die zuletzt benutzte). */
export function applyDefaultAppearance() {
  let last = {};
  try { last = JSON.parse(localStorage.getItem('nexis.lastAppearance') || '{}'); } catch { /* egal */ }
  const saved = state.prefs;
  state.prefs = { theme: 'dark', uiAccent: '#7c5cff', ...last };
  applyAppearance();
  state.prefs = saved;
}

export function rememberAppearance() {
  const { theme, uiAccent, reduceMotion, themeEffects } = state.prefs;
  localStorage.setItem('nexis.lastAppearance', JSON.stringify({ theme, uiAccent, reduceMotion, themeEffects }));
}
