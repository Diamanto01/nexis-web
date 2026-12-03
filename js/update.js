// Update-Fenster der Desktop-App: zeigt neue Versionen an, lädt sie und installiert auf Knopfdruck.
import { api } from './api.js';
import { h, icon } from './dom.js';
import { emit, isWeb } from './state.js';
import { openModal, toast } from './ui.js';
import { renderMarkdown } from './markdown.js';

const DISMISS_KEY = 'nexis.update.later';
let st = { status: 'idle' };
let modal = null;
let els = null;
let installing = false;

export const getUpdateState = () => st;

export async function initUpdates() {
  if (isWeb) return;
  try { handleUpdate(await api('update.state')); } catch { /* egal */ }
}

export function handleUpdate(s) {
  st = s || st;
  emit('update', st);
  renderPill();
  if (st.status === 'available' && !modal && localStorage.getItem(DISMISS_KEY) !== st.version) openUpdateModal();
  refreshModal();
}

function renderPill() {
  const pill = document.getElementById('titlebar-update');
  if (!pill) return;
  const show = ['available', 'downloading', 'ready'].includes(st.status);
  pill.classList.toggle('hidden', !show);
  pill.replaceChildren(icon('download'), st.status === 'downloading' ? `Update ${st.percent || 0} %` : `Update ${st.version || ''} verfügbar`);
  pill.onclick = () => openUpdateModal();
}

export function openUpdateModal() {
  if (modal) return;
  const notes = h('div', { class: 'update-notes msg-content' });
  const meter = h('div', { class: 'meter update-meter hidden' }, h('div', { class: 'meter-fill' }));
  const line = h('div', { class: 'update-status' });
  modal = openModal({
    title: 'Update verfügbar 🎉',
    text: `Nexis ${st.version} ist da – du hast Version ${st.current}. Das Update wird heruntergeladen und installiert, danach startet Nexis von selbst neu.`,
    body: h('div', null, h('div', { class: 'field-label', style: { marginBottom: '8px' } }, 'Was ist neu?'), notes, meter, line),
    actions: [
      { label: 'Später', kind: 'ghost', onClick: () => { localStorage.setItem(DISMISS_KEY, st.version || ''); } },
      {
        label: 'Jetzt aktualisieren',
        kind: 'primary',
        submit: true,
        onClick: async () => {
          localStorage.removeItem(DISMISS_KEY);
          if (st.status === 'ready') { install(); return false; }
          try { await api('update.download'); } catch (e) { toast(e.message, 'error'); }
          return false;
        },
      },
    ],
    onClose: () => { modal = null; els = null; },
  });
  els = { notes, meter, line, btn: modal.el.querySelector('.modal-foot .btn.primary'), later: modal.el.querySelector('.modal-foot .btn.ghost') };
  refreshModal();
}

function install() {
  if (installing) return;
  installing = true;
  if (els) {
    els.line.textContent = 'Wird installiert – Nexis startet gleich neu …';
    els.btn.disabled = true;
    els.later.disabled = true;
  }
  api('update.install').catch((e) => { installing = false; toast(e.message, 'error'); });
}

function refreshModal() {
  if (!els) return;
  els.notes.innerHTML = st.notes ? renderMarkdown(st.notes) : 'Verbesserungen und Fehlerbehebungen.';
  const busy = st.status === 'downloading' || st.status === 'ready';
  els.meter.classList.toggle('hidden', !busy);
  els.meter.firstChild.style.width = `${st.percent || 0}%`;
  if (st.status === 'downloading') {
    els.line.textContent = `Lädt herunter … ${st.percent || 0} %`;
    els.btn.disabled = true;
    els.later.disabled = true;
  } else if (st.status === 'ready') {
    els.line.textContent = 'Heruntergeladen.';
    install();
  } else if (st.status === 'error') {
    els.line.textContent = `Fehler: ${st.error}`;
    els.btn.disabled = false;
    els.later.disabled = false;
  }
}

/** Für die Einstellungen: Status-Text der Update-Prüfung. */
export function updateStatusText(s = st) {
  return {
    dev: 'Entwicklungsversion – Updates nur in der installierten App.',
    unsupported: 'Updates sind mit dieser Verbindung nicht verfügbar.',
    web: 'Die Web-App ist immer aktuell (lädt beim Öffnen die neueste Version).',
    idle: 'Noch nicht geprüft.',
    checking: 'Suche nach Updates …',
    none: 'Du hast die neueste Version. ✔',
    available: `Version ${s.version} ist verfügbar!`,
    downloading: `Lädt Version ${s.version} … ${s.percent || 0} %`,
    ready: 'Update bereit – wird installiert.',
    error: `Update-Prüfung fehlgeschlagen: ${s.error || ''}`,
  }[s.status] || '';
}
