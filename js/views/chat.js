// Direktnachrichten-Ansicht.
import { api } from '../api.js';
import {
  h, icon, iconBtn, fmtStamp, fmtTime, fmtDayLong, fmtSize, fmtDurationWords, autosize, copyText, readFileAsDataUrl, loadImage, spinner,
} from '../dom.js';
import {
  state, on, avatar, displayName, effectiveStatus, STATUS_LABEL, setPref, ensureUsers, isBot, roleBadge, isPremiumMe,
} from '../state.js';
import { botSend, botEdit, botDelete } from '../bot.js';
import {
  groupName, groupIcon, memberPanel, openMembersModal, openAddMembers, groupMenu, systemText,
} from '../groups.js';
import {
  dmEntry, allMessages, loadLatest, loadOlder, hasOlder, markRead, recompute,
} from '../dms.js';
import { renderMarkdown, isEmojiOnly, handleRichClick, EMOJIS } from '../markdown.js';
import { toast, popover, confirmModal } from '../ui.js';
import { startCall, getCall } from '../call.js';
import { renderCallPanel } from './callui.js';
import { profileCard, openProfilePop } from './profile.js';
import * as sounds from '../sounds.js';

const GROUP_GAP = 7 * 60 * 1000;
const MAX_LEN = 4000;
const maxFileMB = () => (isPremiumMe() ? 25 : 8);
const attachmentCache = new Map();

function getAttachmentUrl(att) {
  if (att.dataUrl) return Promise.resolve(att.dataUrl);
  if (!att.path) return Promise.reject(new Error('nicht verfügbar'));
  if (!attachmentCache.has(att.path)) {
    attachmentCache.set(att.path, api('dms.attachment', att.path, att.type).catch((e) => { attachmentCache.delete(att.path); throw e; }));
  }
  return attachmentCache.get(att.path);
}

function openLightbox(src, att) {
  const close = () => { lb.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const lb = h('div', { class: 'lightbox', onClick: (e) => { if (e.target === lb) close(); } },
    h('img', { src, alt: att.name }),
    h('div', { class: 'lb-bar' },
      att.path ? h('button', { class: 'btn sm', onClick: () => api('dms.saveAttachment', att.path, att.name).catch((e) => toast(e.message, 'error')) }, icon('download'), 'Speichern') : null,
      h('button', { class: 'btn sm ghost', onClick: close }, 'Schließen')));
  document.body.append(lb);
  document.addEventListener('keydown', onKey, true);
}

export function renderChat(container, dmId) {
  const e = dmEntry(dmId);
  const otherId = e.otherId;
  const group = !!e.group;
  const me = state.me.id;
  const convTitle = () => (group ? groupName(e) : displayName(state.users.get(otherId)));
  const narrow = () => window.innerWidth <= 1180;
  let editingId = null;
  let deferredRender = false;
  let loadingOlder = false;
  let attachment = null; // { file, name, type, size, dataUrl, width, height }
  let initialUnreadTs = e.firstUnreadTs;

  // ---------------------------------------------------------- Gerüst
  const showMembers = () => { if (narrow()) openMembersModal(e); else { setPref('profilePanel', !state.prefs.profilePanel); renderProfilePanel(); } };
  const headUser = h('div', { class: 'chat-head-user', onClick: (ev) => (group ? showMembers() : openProfilePop(otherId, ev.currentTarget, 'bottom')) });
  const headStatus = h('div', { class: 'chat-head-status' });
  const profileToggle = group
    ? iconBtn('users', { title: 'Mitgliederliste', onClick: showMembers })
    : iconBtn('profile', { title: 'Profil anzeigen', onClick: () => { setPref('profilePanel', !state.prefs.profilePanel); renderProfilePanel(); } });
  const header = h('div', { class: 'page-header' },
    headUser,
    h('div', { class: 'ph-divider' }),
    headStatus,
    h('div', { class: 'ph-actions' },
      group ? iconBtn('userPlus', { title: 'Freunde hinzufügen', onClick: () => openAddMembers(e) }) : iconBtn('phone', { title: 'Sprachanruf starten', onClick: () => startCall(otherId) }),
      group ? null : iconBtn('video', { title: 'Videoanruf starten', onClick: () => startCall(otherId, { video: true }) }),
      profileToggle,
      group ? iconBtn('more', { title: 'Gruppen-Optionen', onClick: (ev) => groupMenu(ev.currentTarget, e) }) : null));

  const callSlot = h('div');
  const messagesEl = h('div', { class: 'chat-messages' });
  const scroller = h('div', { class: 'chat-scroll' }, messagesEl);
  const composerEl = h('div', { class: 'composer' });
  const typingEl = h('div', { class: 'typing-indicator' });
  const mainCol = h('div', { class: 'chat-main' }, callSlot, scroller, typingEl, composerEl);
  const profilePanel = h('aside', { class: 'profile-panel thin-scroll' });
  container.replaceChildren(h('div', { class: 'chat' }, header, h('div', { class: 'chat-content' }, mainCol, profilePanel)));

  const renderHeader = () => {
    if (group) {
      const members = e.meta?.members || [];
      const online = members.filter((id) => id !== me && effectiveStatus(id) !== 'offline').length;
      headUser.replaceChildren(groupIcon(e, 28), h('span', { class: 'name' }, groupName(e)));
      headStatus.replaceChildren(`${members.length} Mitglieder${online ? ` · ${online} online` : ''}`);
      profileToggle.classList.toggle('active', !!state.prefs.profilePanel);
      return;
    }
    const u = state.users.get(otherId);
    headUser.replaceChildren(h('span', { class: 'at' }, '@'), avatar(otherId, { status: true }), h('span', { class: 'name', 'data-name-id': otherId }, displayName(u)));
    const st = effectiveStatus(otherId);
    const extra = u?.statusText ? `${u.statusEmoji ? `${u.statusEmoji} ` : ''}${u.statusText}` : (u?.bio ? u.bio.split('\n')[0].slice(0, 80) : '');
    headStatus.replaceChildren(h('span', { 'data-status-text': otherId }, STATUS_LABEL[st]), extra ? ` · ${extra}` : '');
    const badge = roleBadge(otherId);
    if (badge) headUser.append(badge);
    profileToggle.classList.toggle('active', !!state.prefs.profilePanel);
  };

  const renderProfilePanel = () => {
    profilePanel.classList.toggle('hidden', !state.prefs.profilePanel);
    profileToggle.classList.toggle('active', !!state.prefs.profilePanel);
    if (state.prefs.profilePanel) profilePanel.replaceChildren(group ? (e.meta ? memberPanel(e) : '') : profileCard(otherId));
  };

  // ---------------------------------------------------------- Nachrichten
  const nearBottom = () => scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 120;
  const scrollToBottom = () => { scroller.scrollTop = scroller.scrollHeight; };

  const renderAttachment = (m) => {
    const att = m.attachment;
    if (!att) return null;
    const isImage = (att.type || '').startsWith('image/');
    if (m.pending && m.localPreview && isImage) {
      return h('div', { class: 'msg-attach' }, h('img', { class: 'att-img', src: m.localPreview, alt: att.name }));
    }
    if (isImage && (att.path || att.dataUrl)) {
      const ratio = att.width && att.height ? Math.min(1, 340 / att.height, 460 / att.width) : 1;
      const ph = h('div', { class: 'att-placeholder', style: att.width ? { width: `${Math.round(att.width * ratio)}px`, height: `${Math.round(att.height * ratio)}px` } : null }, spinner());
      const wrap = h('div', { class: 'msg-attach' }, ph);
      getAttachmentUrl(att).then((url) => {
        const stick = nearBottom();
        const img = h('img', { class: 'att-img', src: url, alt: att.name, onClick: () => openLightbox(url, att) });
        ph.replaceWith(img);
        img.addEventListener('load', () => { if (stick) scrollToBottom(); });
      }).catch(() => ph.replaceChildren(icon('image'), ' Bild nicht verfügbar'));
      return wrap;
    }
    return h('div', { class: 'msg-attach' }, h('div', { class: 'att-file' },
      icon('file', 'big'),
      h('div', { style: { flex: '1', minWidth: '0' } }, h('div', { class: 'af-name' }, att.name), h('div', { class: 'af-size' }, fmtSize(att.size || 0))),
      att.path ? iconBtn('download', { title: 'Herunterladen', onClick: () => api('dms.saveAttachment', att.path, att.name).catch((err) => toast(err.message, 'error')) }) : null));
  };

  const actionsFor = (m) => {
    if (m.pending || m.failed || m.type === 'call') return null;
    const own = m.author === me;
    return h('div', { class: 'msg-actions' },
      m.content ? iconBtn('copy', { title: 'Text kopieren', onClick: async () => { if (await copyText(m.content)) toast('Kopiert!', 'success', 1500); } }) : null,
      own && m.content ? iconBtn('edit', { title: 'Bearbeiten', onClick: () => startEdit(m) }) : null,
      own ? iconBtn('trash', { title: 'Löschen (Shift = ohne Nachfrage)', cls: 'del', onClick: (ev) => deleteMessage(m, ev.shiftKey) }) : null);
  };

  const contentEl = (m) => {
    if (!m.content) return null;
    const el = h('div', { class: `msg-content ${isEmojiOnly(m.content) ? 'emoji-only' : ''}`, html: renderMarkdown(m.content) });
    if (m.edited) el.append(h('span', { class: 'edited', title: fmtStamp(m.edited) }, '(bearbeitet)'));
    return el;
  };

  const callRow = (m) => {
    const name = displayName(state.users.get(m.author));
    const missed = m.call?.status !== 'ended';
    let text;
    if (m.call?.status === 'ended') text = [h('b', null, name), ` hat einen ${m.call.video ? 'Videoanruf' : 'Anruf'} gestartet, der ${fmtDurationWords(m.call.duration || 0)} dauerte.`];
    else if (m.call?.status === 'declined') text = ['Anruf von ', h('b', null, name), ' wurde abgelehnt.'];
    else text = [m.author === me ? 'Du hast ' : '', m.author === me ? h('b', null, displayName(state.users.get(otherId))) : h('b', null, name), m.author === me ? ' nicht erreicht.' : ' hat angerufen – verpasster Anruf.'];
    return h('div', { class: 'msg-system' }, h('span', { class: `sys-ico ${missed ? 'missed' : ''}` }, icon(missed ? 'phoneOff' : 'phone')), h('span', null, text), h('span', { class: 'msg-time' }, fmtStamp(m.ts)));
  };

  const renderMessages = (mode = 'auto') => {
    if (editingId) { deferredRender = true; return; }
    const stick = mode === 'bottom' || nearBottom();
    const prevHeight = scroller.scrollHeight;
    const prevTop = scroller.scrollTop;
    const msgs = [...allMessages(e), ...e.pending];
    const frag = document.createDocumentFragment();

    if (hasOlder(e)) frag.append(h('div', { class: 'load-older' }, spinner(), 'Ältere Nachrichten werden geladen…'));
    else {
      if (group) {
        frag.append(h('div', { class: 'chat-intro' },
          groupIcon(e, 84),
          h('h2', null, groupName(e)),
          h('p', null, 'Willkommen in eurer Gruppe! ', h('b', null, `${e.meta?.members.length || 0} Mitglieder`), ' können hier schreiben und Bilder teilen. Alles wird in deinem GitHub-Repo gespeichert.'),
          h('div', { class: 'row' },
            h('button', { class: 'btn sm', onClick: () => openAddMembers(e) }, icon('userPlus'), 'Freunde hinzufügen'),
            h('button', { class: 'btn sm', onClick: () => openMembersModal(e) }, icon('users'), 'Mitglieder'))));
      }
      const u = state.users.get(otherId);
      const isFriend = state.social.friends.includes(otherId);
      const bot = isBot(otherId);
      if (!group) frag.append(h('div', { class: 'chat-intro' },
        avatar(otherId),
        h('h2', null, displayName(u), ' ', roleBadge(otherId)),
        h('div', { class: 'handle' }, u ? `${u.username}#${u.tag}` : ''),
        bot
          ? h('p', null, 'Nexi ist dein Test-Buddy 🤖 Schreib, schick Bilder oder ruf an – Nexi antwortet immer. Dieser Chat bleibt nur auf deinem Gerät.')
          : h('p', null, 'Das ist der Beginn deines Direktnachrichtenverlaufs mit ', h('b', null, `@${displayName(u)}`), '. Alles wird in deinem GitHub-Repo gespeichert.'),
        h('div', { class: 'row' },
          !isFriend && !bot ? h('span', { class: 'muted' }, 'Ihr seid (noch) nicht befreundet.') : null,
          h('button', { class: 'btn sm', onClick: () => startCall(otherId) }, icon('phone'), 'Anrufen'),
          bot ? h('button', { class: 'btn sm', onClick: () => startCall(otherId, { video: true }) }, icon('video'), 'Videoanruf') : null)));
    }

    let prev = null;
    let lastDay = '';
    let unreadMarked = false;
    for (const m of msgs) {
      const dayStr = new Date(m.ts).toDateString();
      if (dayStr !== lastDay) {
        frag.append(h('div', { class: 'day-divider' }, fmtDayLong(m.ts)));
        lastDay = dayStr;
        prev = null;
      }
      if (!unreadMarked && initialUnreadTs && m.ts >= initialUnreadTs && m.author !== me && !m.pending) {
        frag.append(h('div', { class: 'new-divider' }, 'Neu'));
        unreadMarked = true;
        prev = null;
      }
      if (m.type === 'call') { frag.append(callRow(m)); prev = null; continue; }
      if (m.type === 'system') {
        const st = systemText(m);
        frag.append(h('div', { class: 'msg-system' }, h('span', { class: 'sys-ico group' }, icon(st.ico)), h('span', null, st.text), h('span', { class: 'msg-time' }, fmtStamp(m.ts))));
        prev = null;
        continue;
      }
      const first = !prev || prev.author !== m.author || m.ts - prev.ts > GROUP_GAP || prev.type === 'call';
      const u = state.users.get(m.author);
      const row = h('div', { class: `msg-row ${first ? 'first' : ''} ${m.pending ? 'pending' : ''} ${m.failed ? 'failed' : ''}`, 'data-id': m.id },
        h('div', { class: 'msg-gutter' }, first ? avatar(m.author) : h('span', { class: 'msg-hover-time' }, fmtTime(m.ts))),
        h('div', { class: 'msg-main' },
          first ? h('div', { class: 'msg-head' },
            h('span', { class: 'msg-author', 'data-name-id': m.author, style: { '--name-c': u?.accent ? `color-mix(in srgb, ${u.accent} 55%, var(--text))` : null } }, displayName(u)),
            roleBadge(m.author),
            h('span', { class: 'msg-time', title: new Date(m.ts).toLocaleString('de-DE') }, fmtStamp(m.ts))) : null,
          contentEl(m),
          renderAttachment(m),
          m.failed ? h('div', { class: 'msg-fail' }, icon('alert'), m.error || 'Senden fehlgeschlagen',
            h('button', { onClick: () => retry(m) }, 'Erneut senden'),
            h('button', { onClick: () => { e.pending = e.pending.filter((p) => p !== m); renderMessages(); } }, 'Verwerfen')) : null),
        actionsFor(m));
      if (first) {
        row.querySelector('.msg-gutter .avatar')?.addEventListener('click', (ev) => openProfilePop(m.author, ev.currentTarget));
        row.querySelector('.msg-author')?.addEventListener('click', (ev) => openProfilePop(m.author, ev.currentTarget));
      }
      frag.append(row);
      prev = m;
    }
    messagesEl.replaceChildren(frag);
    if (mode === 'older') scroller.scrollTop = scroller.scrollHeight - prevHeight + prevTop;
    else if (stick) scrollToBottom();
    else scroller.scrollTop = prevTop;
  };

  messagesEl.addEventListener('click', (ev) => { handleRichClick(ev, (url) => api('shell.open', url)); });

  const maybeLoadOlder = async () => {
    if (loadingOlder || scroller.scrollTop > 200 || !hasOlder(e)) return;
    loadingOlder = true;
    try {
      await loadOlder(e);
      renderMessages('older');
    } catch (err) { toast(err.message, 'error'); } finally { loadingOlder = false; }
  };
  scroller.addEventListener('scroll', maybeLoadOlder);

  // ---------------------------------------------------------- Bearbeiten / Löschen
  const findDay = (m) => {
    for (const [day, list] of e.loaded) if (list.some((x) => x.id === m.id)) return day;
    return new Date(m.ts).toISOString().slice(0, 10);
  };

  const startEdit = (m) => {
    if (editingId) return;
    const row = messagesEl.querySelector(`[data-id="${m.id}"]`);
    const content = row?.querySelector('.msg-content');
    if (!row || !content) return;
    editingId = m.id;
    row.classList.add('editing');
    const ta = h('textarea', { rows: '1', maxlength: String(MAX_LEN) });
    ta.value = m.content;
    const finish = () => {
      editingId = null;
      row.classList.remove('editing');
      if (deferredRender) { deferredRender = false; }
      renderMessages();
      taMain?.focus();
    };
    const save = async () => {
      const value = ta.value.trim();
      if (!value) { finish(); deleteMessage(m, false); return; }
      if (value === m.content) { finish(); return; }
      ta.disabled = true;
      try {
        const edited = isBot(otherId) ? botEdit(m.id, value) : await api('dms.edit', dmId, findDay(m), m.id, value);
        if (edited) Object.assign(m, edited);
      } catch (err) { toast(err.message, 'error'); }
      finish();
    };
    ta.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); save(); }
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); finish(); }
    });
    ta.addEventListener('input', () => autosize(ta, 300));
    const box = h('div', { class: 'msg-edit' }, ta, h('div', { class: 'hint' }, 'Escape zum ', h('button', { onClick: finish }, 'Abbrechen'), ' • Enter zum ', h('button', { onClick: save }, 'Speichern')));
    content.replaceWith(box);
    autosize(ta, 300);
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  };

  const deleteMessage = async (m, skipConfirm) => {
    if (!skipConfirm) {
      const ok = await confirmModal({ title: 'Nachricht löschen', text: 'Möchtest du diese Nachricht wirklich löschen? Das kann nicht rückgängig gemacht werden.', confirmLabel: 'Löschen', danger: true });
      if (!ok) return;
    }
    const day = findDay(m);
    const list = e.loaded.get(day);
    if (list) e.loaded.set(day, list.filter((x) => x.id !== m.id));
    recompute(e);
    renderMessages();
    if (isBot(otherId)) { botDelete(m.id); return; }
    try { await api('dms.delete', dmId, day, m.id); } catch (err) { toast(err.message, 'error'); }
  };

  // ---------------------------------------------------------- Senden
  let taMain = null;
  const send = async (content, att, existing) => {
    const temp = existing || {
      id: `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      author: me,
      content,
      ts: Date.now(),
      pending: true,
      attachment: att ? { name: att.name, type: att.type, size: att.size } : null,
      localPreview: att?.dataUrl,
      sendData: { content, att },
    };
    temp.pending = true;
    temp.failed = false;
    if (!existing) e.pending.push(temp);
    renderMessages('bottom');
    try {
      const payload = { content: temp.sendData.content };
      const a = temp.sendData.att;
      let r;
      if (isBot(otherId)) r = botSend({ content: payload.content, attachment: a });
      else {
        if (a) payload.attachment = { name: a.name, type: a.type, data: a.dataUrl.split(',')[1], width: a.width, height: a.height };
        r = group ? await api('dms.sendTo', dmId, payload) : await api('dms.send', otherId, payload);
      }
      temp.realId = r.message.id;
      const arr = e.loaded.get(r.day) || [];
      if (!arr.some((x) => x.id === r.message.id)) e.loaded.set(r.day, [...arr, r.message].sort((x, y) => x.ts - y.ts));
      if (!e.days.includes(r.day)) { e.days.push(r.day); e.days.sort(); }
      e.pending = e.pending.filter((p) => p !== temp);
      recompute(e);
      markRead(e);
      initialUnreadTs = 0;
      sounds.sent();
      renderMessages();
    } catch (err) {
      temp.pending = false;
      temp.failed = true;
      temp.error = err.message;
      renderMessages();
    }
  };
  const retry = (m) => send(null, null, m);

  const renderComposer = () => {
    const ta = h('textarea', { rows: '1', placeholder: group ? `Nachricht an ${convTitle()}` : `Nachricht an @${convTitle()}`, maxlength: String(MAX_LEN + 500), spellcheck: 'true' });
    taMain = ta;
    const counter = h('div', { class: 'composer-count hidden' });
    const fileInput = h('input', { type: 'file', class: 'hidden', onChange: () => { if (fileInput.files[0]) setAttachment(fileInput.files[0]); fileInput.value = ''; } });
    const attachSlot = h('div');
    const sendBtn = iconBtn('send', { title: 'Senden (Enter)', cls: 'send', onClick: () => doSend() });

    const updateState = () => {
      const len = ta.value.length;
      counter.classList.toggle('hidden', len < MAX_LEN - 400);
      counter.classList.toggle('over', len > MAX_LEN);
      counter.textContent = `${MAX_LEN - len}`;
      sendBtn.disabled = (!ta.value.trim() && !attachment) || len > MAX_LEN;
    };

    const renderAttachSlot = () => {
      if (!attachment) { attachSlot.replaceChildren(); updateState(); return; }
      const isImg = attachment.type.startsWith('image/');
      attachSlot.replaceChildren(h('div', { class: 'composer-attachment' },
        isImg ? h('img', { class: 'ca-thumb', src: attachment.dataUrl, alt: '' }) : h('div', { class: 'ca-thumb' }, icon('file')),
        h('div', { style: { flex: '1', minWidth: '0' } }, h('div', { class: 'ca-name' }, attachment.name), h('div', { class: 'ca-size' }, fmtSize(attachment.size))),
        iconBtn('trash', { title: 'Entfernen', onClick: () => { attachment = null; renderAttachSlot(); } })));
      updateState();
    };

    const setAttachment = async (file) => {
      if (file.size > maxFileMB() * 1024 * 1024) { toast(isPremiumMe() ? 'Dateien dürfen höchstens 25 MB groß sein.' : 'Dateien dürfen höchstens 8 MB groß sein – mit 💎 Premium bis 25 MB.', 'error'); return; }
      try {
        const dataUrl = await readFileAsDataUrl(file);
        const att = { name: file.name || 'bild.png', type: file.type || 'application/octet-stream', size: file.size, dataUrl };
        if (att.type.startsWith('image/')) {
          try { const img = await loadImage(dataUrl); att.width = img.naturalWidth; att.height = img.naturalHeight; } catch { /* kein Bild */ }
        }
        attachment = att;
        renderAttachSlot();
        ta.focus();
      } catch { toast('Datei konnte nicht gelesen werden.', 'error'); }
    };
    composerApi.setAttachment = setAttachment;

    const doSend = () => {
      const content = ta.value.trim();
      if ((!content && !attachment) || content.length > MAX_LEN) return;
      const att = attachment;
      attachment = null;
      ta.value = '';
      autosize(ta);
      renderAttachSlot();
      send(content, att);
    };

    ta.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); doSend(); }
      else if (ev.key === 'ArrowUp' && !ta.value) {
        const mine = allMessages(e).filter((m) => m.author === me && m.content && m.type !== 'call');
        if (mine.length) { ev.preventDefault(); startEdit(mine[mine.length - 1]); }
      }
    });
    ta.addEventListener('input', () => { autosize(ta); updateState(); });
    ta.addEventListener('paste', (ev) => {
      const file = [...(ev.clipboardData?.files || [])][0];
      if (file) { ev.preventDefault(); setAttachment(file); }
    });

    const emojiBtn = iconBtn('smile', {
      title: 'Emoji',
      onClick: (ev) => {
        const grid = h('div', { class: 'emoji-grid' }, EMOJIS.map((em) => h('button', {
          type: 'button',
          onClick: () => {
            const s = ta.selectionStart ?? ta.value.length;
            ta.value = ta.value.slice(0, s) + em + ta.value.slice(ta.selectionEnd ?? s);
            ta.focus();
            ta.setSelectionRange(s + em.length, s + em.length);
            autosize(ta);
            updateState();
          },
        }, em)));
        popover(ev.currentTarget, h('div', { class: 'emoji-pop' }, h('div', { class: 'ep-title' }, 'Emojis'), grid), { placement: 'top-end' });
      },
    });

    composerEl.replaceChildren(attachSlot,
      h('div', { class: 'composer-box' },
        iconBtn('plusCircle', { title: 'Datei oder Bild hochladen', onClick: () => fileInput.click() }),
        ta, emojiBtn, sendBtn),
      counter, fileInput);
    updateState();
  };
  const composerApi = { setAttachment: null };

  // Drag & Drop
  let dragDepth = 0;
  let dropOverlay = null;
  mainCol.addEventListener('dragenter', (ev) => {
    if (![...(ev.dataTransfer?.types || [])].includes('Files')) return;
    dragDepth++;
    if (!dropOverlay) {
      dropOverlay = h('div', { class: 'drop-overlay' }, h('div', { class: 'drop-card' }, icon('image'), h('h3', null, `Hochladen zu ${group ? '' : '@'}${convTitle()}`), h('p', null, `Bilder und Dateien bis ${maxFileMB()} MB`)));
      mainCol.append(dropOverlay);
    }
  });
  mainCol.addEventListener('dragover', (ev) => ev.preventDefault());
  mainCol.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth && dropOverlay) { dropOverlay.remove(); dropOverlay = null; } });
  mainCol.addEventListener('drop', (ev) => {
    ev.preventDefault();
    dragDepth = 0;
    dropOverlay?.remove();
    dropOverlay = null;
    const file = ev.dataTransfer?.files?.[0];
    if (file && composerApi.setAttachment) composerApi.setAttachment(file);
  });

  // ---------------------------------------------------------- Anruf-Panel
  let callCleanup = null;
  const renderCall = () => {
    const c = getCall();
    const active = !group && c && c.peerId === otherId;
    if (active && !callCleanup) callCleanup = renderCallPanel(callSlot, otherId);
    else if (!active && callCleanup) { callCleanup(); callCleanup = null; callSlot.replaceChildren(); }
  };

  // ---------------------------------------------------------- Start
  renderHeader();
  renderProfilePanel();
  renderComposer();
  renderCall();
  ensureUsers(group ? (e.meta?.members || []) : [otherId]).then(() => { renderHeader(); renderProfilePanel(); renderMessages('bottom'); });
  renderMessages('bottom');

  (async () => {
    try {
      await loadLatest(e);
      while (allMessages(e).length < 30 && hasOlder(e)) await loadOlder(e); // eslint-disable-line no-await-in-loop
      initialUnreadTs = e.firstUnreadTs;
      renderMessages('bottom');
      if (document.hasFocus()) markRead(e);
    } catch (err) { toast(err.message, 'error'); }
  })();

  const onFocus = () => { if (state.view.name === 'dm' && state.view.dmId === dmId) markRead(e); };
  window.addEventListener('focus', onFocus);
  setTimeout(() => taMain?.focus(), 50);

  const offs = [
    on('dm', (id) => { if (id === dmId) { renderMessages(); if (document.hasFocus()) markRead(e); } }),
    on('user', (id) => { if (id === otherId || (group && e.meta?.members.includes(id))) { renderHeader(); renderProfilePanel(); } }),
    on('group', (gid) => { if (gid === dmId) { renderHeader(); renderProfilePanel(); ensureUsers(e.meta?.members || []).then(() => renderMessages()); } }),
    on('users', () => { renderHeader(); }),
    on('social', () => { renderProfilePanel(); }),
    on('presence', () => renderHeader()),
    on('call', renderCall),
    on('typing', (d) => {
      if (d.dmId !== dmId) return;
      typingEl.replaceChildren(d.on ? [h('span', { class: 'dots' }, h('i'), h('i'), h('i')), h('b', null, displayName(state.users.get(d.userId))), ' schreibt…'] : []);
    }),
  ];

  return () => {
    offs.forEach((off) => off());
    window.removeEventListener('focus', onFocus);
    if (callCleanup) callCleanup();
  };
}

export function focusComposer() {
  document.querySelector('.composer textarea')?.focus();
}
