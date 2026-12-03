// Direktnachrichten: Zustand pro Chat, Laden, Ungelesen-Zähler, Benachrichtigungen.
import { api } from './api.js';
import { state, emit, savePrefs, displayName, ensureUsers, isBot } from './state.js';
import * as sounds from './sounds.js';
import { botDay } from './bot.js';
import { groupName, systemPreview } from './groups.js';

export const dmIdFor = (a, b) => [a, b].sort().join('_');
export const isGroupId = (id) => /^g[a-z0-9]{6,32}$/.test(id || '');

export function dmEntry(dmId, otherId) {
  let e = state.dms.get(dmId);
  if (!e) {
    const group = isGroupId(dmId);
    if (!otherId && !group) otherId = dmId.split('_').find((x) => x !== state.me.id) || state.me.id;
    e = { dmId, otherId: group ? null : otherId, group, meta: null, days: [], loaded: new Map(), pending: [], last: null, lastTs: 0, unread: 0, firstUnreadTs: 0 };
    state.dms.set(dmId, e);
  }
  return e;
}

export function allMessages(e) {
  return [...e.loaded.keys()].sort().flatMap((d) => e.loaded.get(d));
}

export function recompute(e) {
  const msgs = allMessages(e);
  const last = msgs[msgs.length - 1] || null;
  e.last = last;
  if (last) e.lastTs = Math.max(e.lastTs, last.ts);
  const lr = state.prefs.lastRead[e.dmId] || 0;
  const unread = msgs.filter((m) => m.author !== state.me.id && m.ts > lr);
  e.unread = unread.length;
  e.firstUnreadTs = unread.length ? unread[0].ts : 0;
}

export async function loadDay(e, day) {
  const msgs = isBot(e.otherId) ? botDay(day) : await api('dms.day', e.dmId, day);
  e.loaded.set(day, msgs);
  recompute(e);
  return msgs;
}

export async function loadLatest(e) {
  if (!e.days.length) return;
  const day = e.days[e.days.length - 1];
  if (!e.loaded.has(day)) await loadDay(e, day);
}

/** Nächsten älteren, noch nicht geladenen Tag laden. Gibt false zurück, wenn es keinen gibt. */
export async function loadOlder(e) {
  const loadedDays = [...e.loaded.keys()].sort();
  const oldest = loadedDays[0];
  const candidates = e.days.filter((d) => !e.loaded.has(d) && (!oldest || d < oldest));
  if (!candidates.length) return false;
  await loadDay(e, candidates[candidates.length - 1]);
  return true;
}

export function hasOlder(e) {
  const loadedDays = [...e.loaded.keys()].sort();
  const oldest = loadedDays[0];
  return e.days.some((d) => !e.loaded.has(d) && (!oldest || d < oldest));
}

export function markRead(e) {
  if (e.last && (state.prefs.lastRead[e.dmId] || 0) < e.last.ts) {
    state.prefs.lastRead[e.dmId] = e.last.ts;
    savePrefs();
  }
  if (e.unread) {
    e.unread = 0;
    emit('unread', e.dmId);
  }
}

export function isViewing(dmId) {
  return state.view.name === 'dm' && state.view.dmId === dmId && document.hasFocus() && !document.querySelector('.settings');
}

export function unhide(dmId) {
  if (state.prefs.hiddenDMs.includes(dmId)) {
    state.prefs.hiddenDMs = state.prefs.hiddenDMs.filter((x) => x !== dmId);
    savePrefs();
  }
}

export function previewText(m) {
  if (!m) return '';
  if (m.type === 'system') return systemPreview(m);
  if (m.type === 'call') return m.call?.status === 'ended' ? '📞 Anruf' : '📞 Verpasster Anruf';
  if (m.attachment && !m.content) return m.attachment.type?.startsWith('image/') ? '🖼️ Bild' : `📎 ${m.attachment.name}`;
  return m.content.replace(/```[\s\S]*?```/g, '[Code]').replace(/(\*\*|__|~~|\|\||`)/g, '').replace(/\s+/g, ' ').slice(0, 80);
}

/** Sync-Ereignis: ein Tages-File eines Chats hat sich geändert. */
export async function handleDmEvent(d) {
  const e = dmEntry(d.dmId, d.otherId);
  const prevLastTs = e.lastTs;
  if (d.deleted) {
    e.days = e.days.filter((x) => x !== d.day);
    e.loaded.delete(d.day);
  } else {
    if (!e.days.includes(d.day)) { e.days.push(d.day); e.days.sort(); }
    e.loaded.set(d.day, d.messages);
  }
  const ids = new Set(d.messages.map((m) => m.id));
  e.pending = e.pending.filter((p) => !p.realId || !ids.has(p.realId));
  recompute(e);
  if (e.group) await ensureUsers([...new Set(d.messages.map((m) => m.author))]);
  else if (!isBot(e.otherId)) await ensureUsers([e.otherId]);
  const fresh = d.messages.filter((m) => m.author !== state.me.id && m.type !== 'system' && m.ts > prevLastTs && m.ts > (state.prefs.lastRead[e.dmId] || 0));
  if (fresh.length) {
    unhide(e.dmId);
    if (isViewing(e.dmId)) markRead(e);
    else notifyIncoming(e, fresh[fresh.length - 1]);
  }
  emit('dm', e.dmId);
  emit('unread', e.dmId);
}

function notifyIncoming(e, m) {
  if (state.prefs.status === 'dnd') return;
  sounds.message();
  api('win.flash').catch(() => {});
  if (state.prefs.notifications && !document.hasFocus()) {
    const author = displayName(state.users.get(m.author));
    pendingNotificationDm = e.dmId;
    const title = e.group ? groupName(e) : author;
    const body = `${e.group ? `${author}: ` : ''}${previewText(m) || 'Neue Nachricht'}`;
    api('win.notify', { title, body }).catch(() => {});
  }
}

export let pendingNotificationDm = null;
export function takePendingNotificationDm() {
  const id = pendingNotificationDm;
  pendingNotificationDm = null;
  return id;
}

export function totalUnread() {
  let n = 0;
  for (const e of state.dms.values()) n += e.unread;
  return n;
}
