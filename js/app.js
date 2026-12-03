// Einstiegspunkt der Oberfläche.
import { api, onEvent } from './api.js';
import { h } from './dom.js';
import {
  state, emit, on, loadPrefs, ensureUsers, refreshPresence, setUser, invalidateAvatar, refreshBindings, BOT_ID, BOT_USER, isWeb, roleOf,
} from './state.js';
import { dmEntry, loadLatest, handleDmEvent, recompute, takePendingNotificationDm } from './dms.js';
import { ensureBotWelcome, botDays, botDmId } from './bot.js';
import { loadGroups, handleGroupEvent } from './groups.js';
import { initUpdates, handleUpdate, requireUpdate, versionLess } from './update.js';
import { applyAppearance, applyDefaultAppearance, rememberAppearance } from './appearance.js';
import { openDm } from './nav.js';
import { toast } from './ui.js';
import * as sounds from './sounds.js';
import { onSignal, getCall, endCall } from './call.js';
import {
  renderAuth, renderSetup, renderConnError, renderBoot,
} from './views/auth.js';
import { renderShell } from './views/shell.js';
import { renderIncoming } from './views/callui.js';

const root = document.getElementById('root');
const titleStatus = document.getElementById('titlebar-status');
let cleanupShell = null;

// ---------------------------------------------------------------- Start
async function boot() {
  applyDefaultAppearance();
  renderBoot(root);
  try {
    state.info = await api('app.info');
  } catch (e) {
    renderBoot(root, `Fehler: ${e.message}`);
    return;
  }
  const info = state.info;
  initUpdates();
  if (!info.configured) {
    renderSetup(root, { onDone: boot, defaults: info.defaults });
    return;
  }
  if (!info.connected) {
    renderConnError(root, info, {
      onRetry: async () => { await api('app.retry'); boot(); },
      onReset: async () => { await api('config.reset'); boot(); },
    });
    return;
  }
  let restoreError = null;
  try {
    const me = await api('auth.restore');
    if (me) { await enterApp(me); return; }
  } catch (e) {
    restoreError = e.message;
  }
  showLogin(restoreError);
}

function showLogin(error) {
  applyDefaultAppearance();
  renderAuth(root, { onAuthed: (me) => enterApp(me), info: state.info });
  if (error) toast(error, 'error', 8000);
}

let seenEpoch = null;
let maintenanceToastShown = false;
let seenPremiumRequests = null;

async function loadAdminInfo() {
  try {
    const info = await api('admin.public');
    state.admin = {
      roles: info.roles, announcement: info.announcement, badges: info.badges || {}, settings: info.settings || state.admin.settings,
      premium: info.premium || {}, premiumConfig: info.premiumConfig || state.admin.premiumConfig, myPremiumRequest: info.myPremiumRequest || null,
    };
    emit('admin');
    if (info.banned) {
      await forceLogout(`Dein Account wurde von einem Admin gesperrt. Grund: ${info.banned}`);
      return false;
    }
    const s = state.admin.settings;
    const isOwner = state.admin.roles.owner === state.me?.id;
    // „Alle abmelden“ vom Besitzer
    if (seenEpoch === null) seenEpoch = s.sessionEpoch;
    else if (s.sessionEpoch !== seenEpoch && !isOwner) {
      await forceLogout('Der Besitzer hat alle abgemeldet. Bitte melde dich neu an.');
      return false;
    }
    applyMaintenance(s.maintenance);
    // Besitzer: Hinweis bei neuen Premium-Anfragen („Ich habe bezahlt“)
    if (isOwner) {
      api('owner.premium').then((pm) => {
        const ids = Object.keys(pm.requests || {});
        if (seenPremiumRequests) {
          for (const id of ids.filter((x) => !seenPremiumRequests.has(x))) {
            ensureUsers([id]).then(() => {
              const u = state.users.get(id);
              const who = u ? `${u.username}#${u.tag}` : 'Jemand';
              toast(`💎 ${who} hat Premium bezahlt – im Admin-Bereich freischalten.`, 'info', 8000);
              sounds.request();
              if (state.prefs.notifications) api('win.notify', { title: '💎 Premium-Anfrage', body: `${who} sagt: bezahlt` }).catch(() => {});
            });
          }
        } else if (ids.length) {
          // Direkt nach dem Login: Anfragen, die kamen, während du offline warst
          toast(ids.length === 1 ? '💎 1 offene Premium-Anfrage – im Admin-Bereich freischalten.' : `💎 ${ids.length} offene Premium-Anfragen – im Admin-Bereich freischalten.`, 'info', 8000);
        }
        seenPremiumRequests = new Set(ids);
      }).catch(() => {});
    }
    // Update erzwingen (nur Desktop – die Web-App ist immer aktuell)
    if (!isWeb && s.minVersion && state.info?.version && versionLess(state.info.version, s.minVersion)) requireUpdate(s.minVersion);
  } catch (e) { console.warn('[nexis] Admin-Infos', e); }
  return true;
}

/** Wartungsmodus: normale Nutzer sehen eine Sperrseite, Besitzer und Admins nicht. */
function applyMaintenance(m) {
  const role = roleOf(state.me?.id);
  let el = document.getElementById('maintenance-gate');
  if (!m?.on || !state.me) { el?.remove(); maintenanceToastShown = false; return; }
  if (role !== 'user') {
    el?.remove();
    if (!maintenanceToastShown) { toast('🛠️ Wartungsmodus ist an – normale Nutzer sehen gerade eine Sperrseite.', 'info', 6000); maintenanceToastShown = true; }
    return;
  }
  if (!el) { el = h('div', { id: 'maintenance-gate', class: 'gate' }); document.body.append(el); }
  el.replaceChildren(h('div', { class: 'gate-card' },
    h('div', { class: 'gate-icon' }, '🛠️'),
    h('h2', null, 'Nexis wird gerade gewartet'),
    h('p', null, m.message || 'Der Besitzer arbeitet gerade an Nexis. Bitte versuch es gleich nochmal.'),
    h('div', { class: 'row', style: { justifyContent: 'center' } },
      h('button', { class: 'btn primary', onClick: () => loadAdminInfo() }, 'Erneut prüfen'),
      h('button', { class: 'btn ghost', onClick: () => logout() }, 'Abmelden'))));
}

async function enterApp(me) {
  renderBoot(root, 'Lade deine Chats…');
  state.me = me;
  state.users.set(me.id, me);
  state.users.set(BOT_ID, BOT_USER);
  loadPrefs();
  applyAppearance();
  rememberAppearance();
  state.view = { name: 'friends', tab: 'online' };
  api('me.status', state.prefs.status).catch(() => {});
  try {
    if (!await loadAdminInfo()) return;
    const [social, dms] = await Promise.all([api('social.get'), api('dms.list')]);
    state.social = social;
    state.dms.clear();
    for (const d of dms) {
      const e = dmEntry(d.dmId, d.otherId);
      e.days = d.days;
    }
    // Gruppenchats
    await loadGroups().catch((err) => console.warn('[nexis] Gruppen', err));
    // Test-Buddy Nexi: lokaler Chat
    ensureBotWelcome();
    const botEntry = dmEntry(botDmId(), BOT_ID);
    botEntry.days = botDays();
    const ids = [...new Set([...social.friends, ...social.incoming, ...social.outgoing, ...dms.map((d) => d.otherId)])];
    await ensureUsers(ids);
    refreshPresence(ids);
    // neueste Nachrichten pro Chat laden (für Vorschau + Ungelesen), max. 4 parallel
    const queue = [...state.dms.values()];
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (queue.length) {
        const e = queue.shift();
        try { await loadLatest(e); recompute(e); } catch (err) { console.warn(err); }
      }
    }));
  } catch (e) {
    toast(`Daten konnten nicht vollständig geladen werden: ${e.message}`, 'error');
  }
  if (cleanupShell) cleanupShell();
  cleanupShell = renderShell(root, { onLogout: logout });
  updateTitle();
}

async function logout(message) {
  if (getCall()) endCall('local');
  try { await api('auth.logout'); } catch (e) { console.warn(e); }
  if (cleanupShell) { cleanupShell(); cleanupShell = null; }
  document.querySelectorAll('#layer-modals > *, #layer-popovers > *').forEach((el) => el.remove());
  state.me = null;
  state.users.clear();
  state.presence.clear();
  state.dms.clear();
  state.social = { friends: [], incoming: [], outgoing: [], since: {} };
  state.admin = { roles: { owner: null, admins: [] }, announcement: null, badges: {}, settings: state.admin.settings };
  seenEpoch = null;
  seenPremiumRequests = null;
  document.getElementById('maintenance-gate')?.remove();
  showLogin(typeof message === 'string' ? message : null);
}

function forceLogout(message) { return logout(message); }

on('reset-connection', async () => {
  if (getCall()) endCall('local');
  try { await api('auth.logout'); } catch { /* egal */ }
  await api('config.reset');
  if (cleanupShell) { cleanupShell(); cleanupShell = null; }
  state.me = null;
  boot();
});

// ---------------------------------------------------------------- Ereignisse vom Hauptprozess
onEvent(async (channel, d) => {
  if (!state.me && !['status', 'rate', 'update'].includes(channel)) return;
  switch (channel) {
    case 'social': {
      const before = new Set(state.social.incoming);
      state.social = d;
      const ids = [...d.friends, ...d.incoming, ...d.outgoing];
      await ensureUsers(ids);
      refreshPresence(ids.filter((id) => !state.presence.has(id)));
      const fresh = d.incoming.filter((id) => !before.has(id));
      if (fresh.length && state.prefs.status !== 'dnd') {
        sounds.request();
        const u = state.users.get(fresh[0]);
        toast(`${u ? `${u.username}#${u.tag}` : 'Jemand'} möchte mit dir befreundet sein!`, 'info', 5000);
        if (!document.hasFocus() && state.prefs.notifications) api('win.notify', { title: 'Neue Freundschaftsanfrage', body: u ? `${u.username}#${u.tag}` : '' }).catch(() => {});
      }
      emit('social');
      break;
    }
    case 'user':
      if (d && !d.deleted && (state.users.has(d.id) || d.id === state.me.id)) setUser(d);
      break;
    case 'presence':
      if (d.presence) state.presence.set(d.id, d.presence); else state.presence.delete(d.id);
      refreshBindings('status', d.id);
      emit('presence', d.id);
      break;
    case 'avatar':
      invalidateAvatar(d.id);
      break;
    case 'dm':
      await handleDmEvent(d);
      break;
    case 'call':
      if (d.caller) await ensureUsers([d.caller, d.callee]);
      await onSignal(d);
      break;
    case 'status':
      state.sync = d;
      updateTitle();
      emit('sync');
      break;
    case 'rate':
      state.rate = d;
      emit('rate');
      break;
    case 'admin':
      await loadAdminInfo();
      break;
    case 'group':
      await handleGroupEvent(d);
      break;
    case 'update':
      handleUpdate(d);
      break;
    case 'notification-click': {
      const dmId = takePendingNotificationDm();
      if (dmId) openDm(dmId);
      break;
    }
    default:
  }
});

on('call', renderIncoming);
on('bot-message', (d) => { if (state.me) handleDmEvent(d); });
on('prefs', () => { if (state.me) { applyAppearance(); rememberAppearance(); } });
on('admin', () => { if (state.me) applyAppearance(); }); // Premium kann sich geändert haben

function updateTitle() {
  const s = state.sync.status;
  if (s === 'offline') titleStatus.replaceChildren(h('span', { class: 'sync-pill' }, h('span', { class: 'dot' }), 'Keine Verbindung zu GitHub – versuche erneut…'));
  else if (s === 'ratelimited') titleStatus.replaceChildren(h('span', { class: 'sync-pill warn' }, h('span', { class: 'dot' }), 'GitHub-Limit erreicht – kurze Pause'));
  else titleStatus.replaceChildren();
}

// Status-Punkte regelmäßig neu bewerten (Online-Zeitfenster läuft ab)
setInterval(() => {
  if (!state.me) return;
  for (const id of state.presence.keys()) refreshBindings('status', id);
  emit('presence-tick');
}, 60 * 1000);

// Externe Links nie im App-Fenster öffnen
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="http"]');
  if (a && !a.dataset.ext) { e.preventDefault(); api('shell.open', a.href); }
});

// Datei-Drops außerhalb des Chats nicht als Navigation behandeln
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

// Handy (Web-App): Die App immer genau in den sichtbaren Bereich legen.
// iOS schiebt die Seite beim Öffnen der Tastatur nach oben und danach nicht immer zurück –
// dadurch verschwand oben die Kopfzeile mit dem Zurück-Pfeil.
if (isWeb && window.visualViewport) {
  const vv = window.visualViewport;
  const rootStyle = document.documentElement.style;
  const fit = () => {
    const keyboard = window.innerHeight - vv.height > 120;
    rootStyle.setProperty('--vvh', `${Math.round(vv.height)}px`);
    rootStyle.setProperty('--vvtop', `${Math.round(vv.offsetTop)}px`);
    document.documentElement.classList.toggle('kb-open', keyboard);
    if (!keyboard && (window.scrollY || vv.offsetTop)) window.scrollTo(0, 0);
  };
  vv.addEventListener('resize', fit);
  vv.addEventListener('scroll', fit);
  window.addEventListener('orientationchange', () => setTimeout(fit, 300));
  document.addEventListener('focusout', () => setTimeout(fit, 120));
  fit();
}

boot();
