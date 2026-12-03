// Freunde-Seite: Online, Alle, Ausstehend, Freund hinzufügen.
import { api } from '../api.js';
import { h, icon, iconBtn, copyText } from '../dom.js';
import {
  state, on, avatar, displayName, effectiveStatus, STATUS_LABEL, isOnline, BOT_ID, isBot, roleBadge,
} from '../state.js';
import { toast, menu, confirmModal } from '../ui.js';
import { openDmWith, navigate } from '../nav.js';
import { startCall } from '../call.js';
import { openProfilePop } from './profile.js';
import { openCreateGroup } from '../groups.js';

const EMPTY_ART = `<svg viewBox="0 0 220 150" fill="none" xmlns="http://www.w3.org/2000/svg">
  <ellipse cx="110" cy="132" rx="80" ry="10" fill="rgba(255,255,255,.04)"/>
  <circle cx="78" cy="70" r="30" fill="url(#ea)" opacity=".9"/><circle cx="142" cy="62" r="22" fill="url(#eb)" opacity=".8"/>
  <path d="M78 70 142 62" stroke="rgba(255,255,255,.35)" stroke-width="3" stroke-dasharray="4 6" stroke-linecap="round"/>
  <circle cx="78" cy="70" r="6" fill="#fff"/><circle cx="142" cy="62" r="5" fill="#fff"/>
  <circle cx="172" cy="104" r="9" fill="rgba(167,139,250,.35)"/><circle cx="40" cy="40" r="6" fill="rgba(34,211,238,.35)"/>
  <defs><linearGradient id="ea" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#a78bfa"/><stop offset="1" stop-color="#6d6af8"/></linearGradient>
  <linearGradient id="eb" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#6d6af8"/><stop offset="1" stop-color="#22d3ee"/></linearGradient></defs></svg>`;

function emptyState(title, text, action) {
  return h('div', { class: 'empty-state' }, h('div', { class: 'art', html: EMPTY_ART }), h('h3', null, title), h('p', null, text), action || null);
}

export function renderFriends(container, initialTab = 'online') {
  let tab = initialTab;
  let query = '';
  const header = h('div', { class: 'page-header' });
  const body = h('div', { class: 'friends-body' });
  container.replaceChildren(h('div', { class: 'friends' }, header, body));

  const renderHeader = () => {
    const pending = state.social.incoming.length;
    const tabBtn = (id, label, extra) => h('button', { class: `tab ${tab === id ? 'active' : ''} ${id === 'add' ? 'add' : ''}`, onClick: () => { tab = id; navigate({ name: 'friends', tab: id }); } }, label, extra || null);
    header.replaceChildren(
      h('div', { class: 'ph-title' }, icon('users'), 'Freunde'),
      h('div', { class: 'ph-divider' }),
      h('div', { class: 'tabs' },
        tabBtn('online', 'Online'),
        tabBtn('all', 'Alle'),
        tabBtn('pending', 'Ausstehend', pending ? h('span', { class: 'badge' }, pending) : null),
        tabBtn('add', 'Freund hinzufügen')),
      h('div', { class: 'ph-actions' },
        h('button', { class: 'btn sm new-group-btn', title: 'Gruppenchat mit Freunden erstellen', onClick: () => openCreateGroup() }, icon('users'), h('span', null, 'Neue Gruppe'))));
  };

  const friendRow = (id, { sub, actions }) => {
    const u = state.users.get(id);
    const row = h('div', { class: 'friend-row', onClick: () => { if (tab === 'online' || tab === 'all') openDmWith(id); } },
      avatar(id, { status: true }),
      h('div', { class: 'fr-text' },
        h('div', { class: 'fr-name' }, h('span', { 'data-name-id': id }, displayName(u)), roleBadge(id), h('span', { class: 'tag-num' }, u && !isBot(id) ? `${u.username}#${u.tag}` : '')),
        h('div', { class: 'fr-sub' }, sub)),
      h('div', { class: 'fr-actions', onClick: (e) => e.stopPropagation() }, actions));
    row.querySelector('.avatar').addEventListener('click', (e) => { e.stopPropagation(); openProfilePop(id, e.currentTarget); });
    return row;
  };

  const act = async (fn, okMsg) => {
    try { await fn(); if (okMsg) toast(okMsg, 'success'); } catch (e) { toast(e.message, 'error'); }
  };

  const renderList = () => {
    const real = state.social.friends.filter((id) => state.users.has(id));
    const all = [BOT_ID, ...real];
    let list = tab === 'online' ? all.filter(isOnline) : all;
    if (query) {
      const q = query.toLowerCase();
      list = list.filter((id) => {
        const u = state.users.get(id);
        return `${u.displayName} ${u.username}#${u.tag}`.toLowerCase().includes(q);
      });
    }
    list.sort((a, b) => (isBot(b) - isBot(a)) || displayName(state.users.get(a)).localeCompare(displayName(state.users.get(b)), 'de'));

    const search = h('input', { class: 'input', placeholder: 'Suchen', value: query, onInput: (e) => { query = e.target.value; renderList(); searchFocus(); } });
    const searchFocus = () => { const el = body.querySelector('.friends-search input'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } };

    const hint = !real.length ? h('div', { class: 'friends-hint' }, icon('sparkles'),
      h('span', null, 'Noch keine echten Freunde? Teste alles mit ', h('b', null, 'Nexi'), ' – oder lade Freunde unter „Freund hinzufügen“ mit ihrem Name#1234 ein.')) : null;
    body.replaceChildren(
      hint,
      h('div', { class: 'friends-search' }, icon('search'), search),
      h('div', { class: 'list-title' }, `${tab === 'online' ? 'Online' : 'Alle Freunde'} — ${list.length}`),
      list.map((id) => {
        const st = effectiveStatus(id);
        const u = state.users.get(id);
        const custom = u?.statusText ? ` · ${u.statusEmoji ? `${u.statusEmoji} ` : ''}${u.statusText}` : '';
        if (isBot(id)) {
          return friendRow(id, {
            sub: `Test-Buddy · antwortet immer${custom}`,
            actions: [
              iconBtn('message', { title: 'Nachricht', onClick: () => openDmWith(id) }),
              iconBtn('phone', { title: 'Anrufen', onClick: () => startCall(id) }),
              iconBtn('video', { title: 'Videoanruf', onClick: () => startCall(id, { video: true }) }),
            ],
          });
        }
        return friendRow(id, {
          sub: [h('span', { 'data-status-text': id }, STATUS_LABEL[st]), custom],
          actions: [
            iconBtn('message', { title: 'Nachricht', onClick: () => openDmWith(id) }),
            iconBtn('phone', { title: 'Anrufen', onClick: () => startCall(id) }),
            iconBtn('more', {
              title: 'Mehr',
              onClick: (e) => menu(e.currentTarget, [
                { label: 'Videoanruf starten', icon: 'video', onClick: () => startCall(id, { video: true }) },
                { label: 'Profil anzeigen', icon: 'profile', onClick: () => openProfilePop(id, e.target.closest('.friend-row').querySelector('.avatar')) },
                { label: 'Tag kopieren', icon: 'copy', onClick: async () => { const u = state.users.get(id); if (await copyText(`${u.username}#${u.tag}`)) toast('Tag kopiert!', 'success', 1800); } },
                'sep',
                {
                  label: 'Freund entfernen',
                  icon: 'userX',
                  danger: true,
                  onClick: async () => {
                    const ok = await confirmModal({ title: `${displayName(state.users.get(id))} entfernen`, text: 'Bist du sicher? Eure Chats bleiben erhalten.', confirmLabel: 'Freund entfernen', danger: true });
                    if (ok) act(() => api('social.remove', id), 'Freund entfernt.');
                  },
                },
              ], { placement: 'bottom' }),
            }),
          ],
        });
      }));
  };

  const renderPending = () => {
    const inc = state.social.incoming;
    const out = state.social.outgoing;
    if (!inc.length && !out.length) {
      body.replaceChildren(emptyState('Keine offenen Anfragen', 'Hier erscheinen Freundschaftsanfragen, die du bekommst oder verschickst.'));
      return;
    }
    body.replaceChildren(
      h('div', { class: 'list-title' }, `Ausstehend — ${inc.length + out.length}`),
      inc.map((id) => friendRow(id, {
        sub: 'Eingehende Freundschaftsanfrage',
        actions: [
          iconBtn('check', { title: 'Annehmen', cls: 'ok', onClick: () => act(() => api('social.accept', id), 'Ihr seid jetzt Freunde! 🎉') }),
          iconBtn('x', { title: 'Ablehnen', cls: 'no', onClick: () => act(() => api('social.decline', id)) }),
        ],
      })),
      out.map((id) => friendRow(id, {
        sub: 'Ausgehende Freundschaftsanfrage',
        actions: [iconBtn('x', { title: 'Zurückziehen', cls: 'no', onClick: () => act(() => api('social.cancel', id), 'Anfrage zurückgezogen.') })],
      })));
  };

  const renderAdd = () => {
    const input = h('input', { placeholder: 'Benutzername#0000', spellcheck: 'false', maxlength: '40' });
    const btn = h('button', { class: 'btn primary', type: 'submit', disabled: true }, 'Freundschaftsanfrage senden');
    const box = h('div', { class: 'add-box' }, input, btn);
    const msg = h('div', { class: 'add-msg' });
    input.addEventListener('input', () => {
      btn.disabled = !input.value.trim();
      box.classList.remove('success', 'error');
      msg.textContent = '';
    });
    const form = h('form', { class: 'add-friend' },
      h('h2', null, 'Freund hinzufügen'),
      h('p', null, 'Du kannst Freunde mit ihrem Nexis-Namen und Tag hinzufügen – zum Beispiel ', h('b', null, 'Nova#0420'), '. Groß-/Kleinschreibung ist egal.'),
      box, msg,
      h('div', { class: 'my-tag-card' },
        avatar(state.me.id, { status: true }),
        h('div', null, h('div', { class: 'mt-label' }, 'Dein Nexis-Tag'), h('div', { class: 'mt-tag' }, state.me.username, h('span', { class: 'tag-num' }, `#${state.me.tag}`))),
        h('button', { type: 'button', class: 'btn sm', onClick: async () => { if (await copyText(`${state.me.username}#${state.me.tag}`)) toast('Tag kopiert – schick ihn deinen Freunden!', 'success'); } }, icon('copy'), 'Kopieren')));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const value = input.value.trim();
      if (!value) return;
      btn.disabled = true;
      try {
        const r = await api('social.request', value);
        box.classList.add('success');
        msg.className = 'add-msg ok';
        msg.textContent = r.result === 'accepted'
          ? `${r.user.username} hatte dir schon eine Anfrage geschickt – ihr seid jetzt Freunde! 🎉`
          : `Erfolg! Deine Freundschaftsanfrage an ${r.user.username}#${r.user.tag} wurde gesendet.`;
        input.value = '';
      } catch (err) {
        box.classList.add('error');
        msg.className = 'add-msg err';
        msg.textContent = err.message;
        btn.disabled = false;
      }
    });
    body.replaceChildren(form);
    setTimeout(() => input.focus(), 30);
  };

  const render = () => {
    renderHeader();
    if (tab === 'pending') renderPending();
    else if (tab === 'add') { if (!body.querySelector('.add-friend')) renderAdd(); }
    else renderList();
  };

  render();
  const offs = [
    on('social', render),
    on('users', () => { if (tab !== 'add') render(); }),
    on('presence', () => { if (tab === 'online') renderList(); }),
    on('presence-tick', () => { if (tab === 'online') renderList(); }),
  ];
  return () => offs.forEach((off) => off());
}
