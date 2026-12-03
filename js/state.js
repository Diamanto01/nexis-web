import { api } from './api.js';
import { h } from './dom.js';

// ---------------------------------------------------------------- Zentraler Zustand
export const state = {
  info: null,
  me: null,
  users: new Map(),     // id -> öffentliches Profil
  presence: new Map(),  // id -> { status, lastSeen }
  social: { friends: [], incoming: [], outgoing: [], since: {} },
  dms: new Map(),       // dmId -> Chat-Eintrag (siehe dms.js)
  view: { name: 'friends', tab: 'online' },
  prefs: {},
  sync: { status: 'online', message: '' },
  rate: null,
  admin: { roles: { owner: null, admins: [] }, announcement: null, badges: {}, premium: {}, premiumConfig: { enabled: false, price: '2', paypal: '' }, myPremiumRequest: null, settings: { maintenance: { on: false, message: '' }, minVersion: '', sessionEpoch: 0, registration: { mode: 'open' }, adminPerms: {} } },
};

export const platform = window.nexis?.platform || 'desktop';
export const isWeb = platform === 'web';

// ---------------------------------------------------------------- Rollen
export function roleOf(id) {
  const r = state.admin.roles;
  if (r.owner && r.owner === id) return 'owner';
  if (r.admins.includes(id)) return 'admin';
  return 'user';
}
export const isAdminMe = () => !!state.me && roleOf(state.me.id) !== 'user';

// ---------------------------------------------------------------- 💎 Premium
export const PREMIUM = { uploadMB: 25, freeUploadMB: 8, groupMax: 25, freeGroupMax: 10, themes: ['crimson'], decorations: ['rainbow', 'neon', 'fire', 'ice'] };
export const isPremium = (id) => !!id && (roleOf(id) === 'owner' || !!state.admin.premium?.[id]);
export const isPremiumMe = () => !!state.me && isPremium(state.me.id);

/** Abzeichen hinter Namen: Besitzer, Admin, Bot und eigene Abzeichen (vom Besitzer vergeben). */
export function roleBadge(id) {
  if (id === BOT_ID) return h('span', { class: 'role-badge bot', title: 'Test-Buddy' }, 'BOT');
  const out = [];
  const role = roleOf(id);
  if (role === 'owner') out.push(h('span', { class: 'role-badge owner', title: 'Besitzer von Nexis' }, '👑 Besitzer'));
  if (role === 'admin') out.push(h('span', { class: 'role-badge admin', title: 'Admin' }, '🛡️ Admin'));
  if (state.admin.premium?.[id]) out.push(h('span', { class: 'role-badge premium', title: 'Unterstützt Nexis mit Premium' }, '💎 Premium'));
  for (const b of state.admin.badges?.[id] || []) {
    out.push(h('span', { class: 'role-badge custom', style: { '--badge-c': b.color }, title: 'Abzeichen vom Besitzer' }, `${b.emoji ? `${b.emoji} ` : ''}${b.text}`.trim()));
  }
  return out.length ? out : null;
}

// ---------------------------------------------------------------- Test-Buddy (lokaler Bot)
export const BOT_ID = 'nexis-bot';
export const BOT_USER = {
  id: BOT_ID,
  username: 'Nexi',
  tag: '0000',
  displayName: 'Nexi',
  bio: 'Ich bin dein Test-Buddy 🤖 Schreib mir oder ruf mich an – ich antworte immer. Perfekt, um Nexis auszuprobieren, auch wenn noch keine Freunde da sind.',
  accent: '#22d3ee',
  banner: '#7c5cff',
  pronouns: 'Bot',
  statusText: 'Immer für dich da',
  statusEmoji: '🤖',
  decoration: 'neon',
  createdAt: Date.UTC(2026, 11, 2),
  bot: true,
};
export const isBot = (id) => id === BOT_ID;
const BOT_AVATAR = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#22d3ee"/><stop offset="1" stop-color="#7c5cff"/></linearGradient></defs><rect width="64" height="64" fill="url(#g)"/><rect x="16" y="20" width="32" height="26" rx="9" fill="#fff"/><circle cx="26" cy="33" r="4" fill="#3b2aa8"/><circle cx="38" cy="33" r="4" fill="#3b2aa8"/><path d="M27 41q5 3 10 0" stroke="#3b2aa8" stroke-width="2.5" fill="none" stroke-linecap="round"/><path d="M32 20v-6" stroke="#fff" stroke-width="3" stroke-linecap="round"/><circle cx="32" cy="12" r="3.5" fill="#fff"/></svg>`)}`;

const listeners = new Map();
export function on(evt, fn) {
  if (!listeners.has(evt)) listeners.set(evt, new Set());
  listeners.get(evt).add(fn);
  return () => listeners.get(evt).delete(fn);
}
export function emit(evt, data) {
  for (const fn of listeners.get(evt) || []) {
    try { fn(data); } catch (e) { console.error(`[nexis] Fehler in "${evt}"`, e); }
  }
}

// ---------------------------------------------------------------- Einstellungen (lokal, pro Account)
const DEFAULT_PREFS = {
  status: 'online',
  lastRead: {},
  hiddenDMs: [],
  notifications: true,
  sounds: true,
  audioIn: '',
  audioOut: '',
  videoIn: '',
  noiseSuppression: true,
  selfMute: false,
  selfDeaf: false,
  profilePanel: true,
  // Darstellung
  theme: 'dark',
  uiAccent: '#7c5cff',
  fontSize: 15,
  density: 'cozy',
  chatBg: 'none',
  avatarShape: 'circle',
  reduceMotion: false,
  themeEffects: true,
  soundStyle: 'classic',
  volume: 80,
  dismissedAnnouncement: '',
};

export function loadPrefs() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(`nexis.prefs.${state.me.id}`) || '{}'); } catch { /* leer */ }
  state.prefs = { ...DEFAULT_PREFS, ...saved };
}
export function savePrefs() {
  if (!state.me) return;
  localStorage.setItem(`nexis.prefs.${state.me.id}`, JSON.stringify(state.prefs));
}
export function setPref(key, value) {
  state.prefs[key] = value;
  savePrefs();
  emit('prefs', key);
}

// ---------------------------------------------------------------- Nutzer
export function displayName(u) {
  if (!u) return 'Unbekannt';
  return u.displayName || u.username || 'Unbekannt';
}
export function handle(u) { return u ? `${u.username}#${u.tag}` : ''; }
export function userById(id) { return state.users.get(id); }

const loadingUsers = new Map();
export async function ensureUsers(ids) {
  const missing = [...new Set(ids)].filter((id) => id && !state.users.has(id) && !loadingUsers.has(id));
  if (missing.length) {
    const p = api('users.get', missing).then((list) => {
      for (const u of list) state.users.set(u.id, u);
      emit('users');
    }).catch((e) => console.warn('[nexis] Nutzer laden', e)).finally(() => missing.forEach((id) => loadingUsers.delete(id)));
    missing.forEach((id) => loadingUsers.set(id, p));
  }
  await Promise.all([...new Set(ids)].map((id) => loadingUsers.get(id)).filter(Boolean));
}

export function setUser(u) {
  if (!u) return;
  state.users.set(u.id, u);
  if (state.me && u.id === state.me.id) state.me = u;
  refreshBindings('user', u.id);
  emit('user', u.id);
}

// ---------------------------------------------------------------- Status
export const STATUS_LABEL = { online: 'Online', idle: 'Abwesend', dnd: 'Bitte nicht stören', invisible: 'Unsichtbar', offline: 'Offline' };
const ONLINE_WINDOW = 11 * 60 * 1000;

export function effectiveStatus(id) {
  if (id === BOT_ID) return 'online';
  if (state.me && id === state.me.id) return state.prefs.status || 'online';
  const p = state.presence.get(id);
  if (!p || !p.status) return 'offline';
  if (Date.now() - (p.lastSeen || 0) > ONLINE_WINDOW) return 'offline';
  if (p.status === 'invisible' || p.status === 'offline') return 'offline';
  return p.status;
}
export function isOnline(id) { return effectiveStatus(id) !== 'offline' && effectiveStatus(id) !== 'invisible'; }

export async function refreshPresence(ids) {
  if (!ids.length) return;
  try {
    const map = await api('users.presence', ids);
    for (const [id, p] of Object.entries(map)) {
      if (p) state.presence.set(id, p); else state.presence.delete(id);
      refreshBindings('status', id);
    }
    emit('presence');
  } catch (e) { console.warn('[nexis] Status laden', e); }
}

// ---------------------------------------------------------------- Avatare
const avatarCache = new Map(); // id -> Promise<dataUrl|null>
export function getAvatarUrl(id, force = false) {
  if (id === BOT_ID) return Promise.resolve(BOT_AVATAR);
  if (force || !avatarCache.has(id)) avatarCache.set(id, api('users.avatar', id).catch(() => null));
  return avatarCache.get(id);
}
export function invalidateAvatar(id) {
  avatarCache.delete(id);
  refreshBindings('avatar', id);
}

function initials(u) {
  const n = displayName(u).trim();
  return (n[0] || '?').toUpperCase();
}

function applyAvatar(el, id) {
  getAvatarUrl(id).then((url) => {
    if (!el.isConnected && !el.dataset.pending) return;
    let img = el.querySelector(':scope > img');
    if (url) {
      if (!img) { img = h('img', { alt: '' }); el.prepend(img); }
      img.src = url;
      el.classList.add('has-img');
    } else {
      if (img) img.remove();
      el.classList.remove('has-img');
    }
    delete el.dataset.pending;
  });
}

/** Avatar-Element, das sich bei Profil-/Bild-/Statusänderungen selbst aktualisiert. */
export function avatar(id, { status = false, size } = {}) {
  const u = state.users.get(id);
  const deco = u?.decoration && u.decoration !== 'none' ? ` deco deco-${u.decoration}` : '';
  const el = h('div', {
    class: `avatar${deco}`,
    'data-avatar-id': id,
    style: { '--accent-c': u?.accent || '#7c5cff', width: size ? `${size}px` : null, height: size ? `${size}px` : null, fontSize: size ? `${Math.round(size * 0.4)}px` : null },
  }, h('span', { class: 'avatar-initial' }, initials(u)));
  el.dataset.pending = '1';
  applyAvatar(el, id);
  if (status) el.append(statusDot(id));
  return el;
}

export function statusDot(id) {
  return h('span', { class: `status-dot status-${effectiveStatus(id)}`, 'data-status-id': id, title: STATUS_LABEL[effectiveStatus(id)] });
}

export function nameEl(id, tag = 'span', cls = '') {
  return h(tag, { class: cls, 'data-name-id': id }, displayName(state.users.get(id)));
}

export function refreshBindings(kind, id) {
  if (kind === 'status') {
    const st = effectiveStatus(id);
    document.querySelectorAll(`[data-status-id="${id}"]`).forEach((el) => {
      el.className = `status-dot status-${st}`;
      el.title = STATUS_LABEL[st];
    });
    document.querySelectorAll(`[data-status-text="${id}"]`).forEach((el) => { el.textContent = STATUS_LABEL[st]; });
  } else if (kind === 'avatar') {
    document.querySelectorAll(`[data-avatar-id="${id}"]`).forEach((el) => applyAvatar(el, id));
  } else if (kind === 'user') {
    const u = state.users.get(id);
    document.querySelectorAll(`[data-name-id="${id}"]`).forEach((el) => { el.textContent = displayName(u); });
    document.querySelectorAll(`[data-avatar-id="${id}"]`).forEach((el) => {
      el.style.setProperty('--accent-c', u?.accent || '#7c5cff');
      [...el.classList].filter((c) => c.startsWith('deco')).forEach((c) => el.classList.remove(c));
      if (u?.decoration && u.decoration !== 'none') el.classList.add('deco', `deco-${u.decoration}`);
      const ini = el.querySelector('.avatar-initial');
      if (ini) ini.textContent = initials(u);
    });
  }
}
