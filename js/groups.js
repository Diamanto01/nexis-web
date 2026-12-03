// Gruppenchats: Erstellen, Bearbeiten, Mitglieder, Gruppenbild, System-Nachrichten.
import { api } from './api.js';
import { h, icon, iconBtn } from './dom.js';
import {
  state, emit, avatar, displayName, ensureUsers, effectiveStatus, STATUS_LABEL, isPremium, isPremiumMe,
} from './state.js';
import { dmEntry, recompute } from './dms.js';
import { openModal, toast, confirmModal, menu } from './ui.js';
import { navigate, openFriends } from './nav.js';
import { openProfilePop } from './views/profile.js';

export const MAX_GROUP = 10;
/** Maximale Gruppengröße: 25, wenn der Gruppen-Ersteller 💎 Premium hat. */
export const groupMax = (e) => (e?.meta?.owner && isPremium(e.meta.owner) ? 25 : MAX_GROUP);
export const GROUP_ICONS = ['🎮', '🔥', '🌙', '⚡', '🎧', '🍕', '🌸', '🚀', '💬', '✨', '🐱', '🎉', '🏆', '📚', '🎬', '💜'];

/** Name einer Gruppe – oder automatisch aus den Mitgliedernamen. */
export function groupName(e) {
  const m = e?.meta;
  if (!m) return 'Gruppe';
  if (m.name) return m.name;
  const others = m.members.filter((id) => id !== state.me?.id).map((id) => displayName(state.users.get(id)));
  if (!others.length) return 'Leere Gruppe';
  if (others.length <= 3) return others.join(', ');
  return `${others.slice(0, 2).join(', ')} und ${others.length - 2} weitere`;
}

export function groupIcon(e, size = 40) {
  const m = e?.meta || {};
  return h('div', {
    class: 'group-icon',
    style: { width: `${size}px`, height: `${size}px`, fontSize: `${Math.round(size * 0.5)}px`, '--accent-c': m.color || '#7c5cff' },
    title: groupName(e),
  }, m.icon || '👥');
}

export function openGroup(gid) {
  navigate({ name: 'dm', dmId: gid });
}

// ---------------------------------------------------------------- Ereignisse
export async function handleGroupEvent(d) {
  if (d.member && d.meta) {
    const e = dmEntry(d.groupId);
    e.meta = d.meta;
    await ensureUsers(d.meta.members);
    emit('group', d.groupId);
    emit('dm', d.groupId);
    return;
  }
  const e = state.dms.get(d.groupId);
  if (!e) return;
  const name = groupName(e);
  state.dms.delete(d.groupId);
  if (state.view.name === 'dm' && state.view.dmId === d.groupId) openFriends();
  toast(`Du bist nicht mehr in der Gruppe „${name}“.`);
  emit('dm', d.groupId);
}

export async function loadGroups() {
  const list = await api('groups.list');
  const ids = new Set();
  for (const g of list) {
    const e = dmEntry(g.groupId);
    e.meta = g.meta;
    e.days = g.days;
    g.meta.members.forEach((id) => ids.add(id));
  }
  await ensureUsers([...ids]);
  return list;
}

// ---------------------------------------------------------------- Freunde auswählen
function friendPicker({ exclude = [], max = MAX_GROUP - 1, preselect = [] }) {
  const chosen = new Set(preselect.filter((id) => !exclude.includes(id)));
  let query = '';
  const list = h('div', { class: 'pick-list thin-scroll' });
  const counter = h('div', { class: 'pick-count' });
  const search = h('input', { class: 'input', placeholder: 'Freunde suchen', spellcheck: 'false' });
  const render = () => {
    const q = query.toLowerCase();
    const friends = state.social.friends
      .filter((id) => state.users.has(id) && !exclude.includes(id))
      .filter((id) => { const u = state.users.get(id); return !q || `${u.displayName} ${u.username}#${u.tag}`.toLowerCase().includes(q); })
      .sort((a, b) => displayName(state.users.get(a)).localeCompare(displayName(state.users.get(b)), 'de'));
    counter.textContent = `${chosen.size} / ${max} ausgewählt`;
    list.replaceChildren(...(friends.length ? friends.map((id) => {
      const u = state.users.get(id);
      const on = chosen.has(id);
      return h('button', {
        type: 'button',
        class: `pick-item ${on ? 'sel' : ''}`,
        onClick: () => {
          if (on) chosen.delete(id);
          else if (chosen.size >= max) { toast(`Höchstens ${max + 1} Mitglieder pro Gruppe.`); return; } else chosen.add(id);
          render();
        },
      }, avatar(id, { status: true, size: 34 }),
      h('span', { class: 'pi-name' }, displayName(u), h('span', { class: 'tag-num' }, ` ${u.username}#${u.tag}`)),
      h('span', { class: 'pick-check' }, on ? icon('check') : null));
    }) : [h('div', { class: 'muted', style: { padding: '14px' } }, state.social.friends.length ? 'Keine passenden Freunde.' : 'Du brauchst zuerst Freunde, um eine Gruppe zu erstellen.')]));
  };
  search.addEventListener('input', () => { query = search.value; render(); });
  render();
  return { el: h('div', null, search, counter, list), chosen };
}

function iconPicker(current) {
  let value = current || GROUP_ICONS[Math.floor(Math.random() * GROUP_ICONS.length)];
  const row = h('div', { class: 'icon-pick' });
  const render = () => row.replaceChildren(...GROUP_ICONS.map((em) => h('button', { type: 'button', class: value === em ? 'sel' : '', onClick: () => { value = em; render(); } }, em)));
  render();
  return { el: row, get value() { return value; } };
}

// ---------------------------------------------------------------- Dialoge
export function openCreateGroup(preselect = []) {
  if (!state.social.friends.length) { toast('Füge zuerst Freunde hinzu – dann kannst du Gruppen erstellen.'); return; }
  const name = h('input', { class: 'input', maxlength: '48', placeholder: 'z. B. Zock-Runde (optional)' });
  const icons = iconPicker();
  const picker = friendPicker({ preselect, max: (isPremiumMe() ? 25 : MAX_GROUP) - 1 });
  openModal({
    title: 'Gruppe erstellen',
    text: `Wähle bis zu ${(isPremiumMe() ? 25 : MAX_GROUP) - 1} Freunde aus${isPremiumMe() ? ' (💎 Premium)' : ''}. Alle können schreiben, Bilder schicken und weitere Freunde einladen.`,
    body: h('div', null,
      h('div', { class: 'field' }, h('label', { class: 'field-label' }, 'Gruppenname'), name),
      h('div', { class: 'field' }, h('label', { class: 'field-label' }, 'Gruppenbild'), icons.el),
      h('div', { class: 'field' }, h('label', { class: 'field-label' }, 'Mitglieder'), picker.el)),
    actions: [
      { label: 'Abbrechen', kind: 'ghost' },
      {
        label: 'Gruppe erstellen',
        kind: 'primary',
        submit: true,
        onClick: async () => {
          if (!picker.chosen.size) throw new Error('Wähle mindestens einen Freund aus.');
          const r = await api('groups.create', { name: name.value, icon: icons.value, members: [...picker.chosen] });
          const e = dmEntry(r.groupId);
          e.meta = r.meta;
          if (!e.days.includes(r.day)) e.days.push(r.day);
          recompute(e);
          toast('Gruppe erstellt! 🎉', 'success');
          openGroup(r.groupId);
        },
      },
    ],
  });
}

export function openAddMembers(e) {
  const free = groupMax(e) - e.meta.members.length;
  if (free <= 0) { toast(`Die Gruppe ist voll (${groupMax(e)} Mitglieder).`); return; }
  const picker = friendPicker({ exclude: e.meta.members, max: free });
  openModal({
    title: `Freunde zu „${groupName(e)}“ hinzufügen`,
    body: picker.el,
    actions: [
      { label: 'Abbrechen', kind: 'ghost' },
      {
        label: 'Hinzufügen',
        kind: 'primary',
        submit: true,
        onClick: async () => {
          if (!picker.chosen.size) throw new Error('Wähle mindestens einen Freund aus.');
          await api('groups.add', e.dmId, [...picker.chosen]);
          toast('Hinzugefügt!', 'success');
        },
      },
    ],
  });
}

export function openEditGroup(e) {
  const name = h('input', { class: 'input', maxlength: '48', value: e.meta.name || '', placeholder: groupName(e) });
  const icons = iconPicker(e.meta.icon);
  openModal({
    title: 'Gruppe bearbeiten',
    body: h('div', null,
      h('div', { class: 'field' }, h('label', { class: 'field-label' }, 'Gruppenname'), name, h('div', { class: 'field-hint' }, 'Leer lassen = Namen der Mitglieder.')),
      h('div', { class: 'field' }, h('label', { class: 'field-label' }, 'Gruppenbild'), icons.el)),
    actions: [
      { label: 'Abbrechen', kind: 'ghost' },
      {
        label: 'Speichern',
        kind: 'primary',
        submit: true,
        onClick: async () => {
          if (name.value.trim() !== (e.meta.name || '')) await api('groups.update', e.dmId, { name: name.value });
          if (icons.value !== e.meta.icon) await api('groups.update', e.dmId, { icon: icons.value });
          toast('Gruppe gespeichert.', 'success');
        },
      },
    ],
  });
}

export async function leaveGroup(e) {
  const ok = await confirmModal({
    title: `„${groupName(e)}“ verlassen?`,
    text: 'Du siehst die Nachrichten dieser Gruppe danach nicht mehr – außer jemand fügt dich wieder hinzu.',
    confirmLabel: 'Gruppe verlassen',
    danger: true,
  });
  if (!ok) return;
  try {
    await api('groups.remove', e.dmId, state.me.id);
    state.dms.delete(e.dmId);
    openFriends();
    emit('dm', e.dmId);
    toast('Gruppe verlassen.');
  } catch (err) { toast(err.message, 'error'); }
}

async function removeMember(e, uid) {
  const ok = await confirmModal({ title: `${displayName(state.users.get(uid))} entfernen?`, text: 'Die Person sieht die Gruppe danach nicht mehr.', confirmLabel: 'Entfernen', danger: true });
  if (!ok) return;
  try { await api('groups.remove', e.dmId, uid); toast('Entfernt.', 'success'); } catch (err) { toast(err.message, 'error'); }
}

export function groupMenu(anchor, e) {
  menu(anchor, [
    { label: 'Freunde hinzufügen', icon: 'userPlus', onClick: () => openAddMembers(e) },
    { label: 'Gruppe bearbeiten', icon: 'edit', onClick: () => openEditGroup(e) },
    { label: 'Mitglieder anzeigen', icon: 'users', onClick: () => openMembersModal(e) },
    'sep',
    { label: 'Gruppe verlassen', icon: 'logout', danger: true, onClick: () => leaveGroup(e) },
  ], { placement: 'bottom' });
}

// ---------------------------------------------------------------- Mitgliederliste
export function memberList(e) {
  const m = e.meta;
  const me = state.me.id;
  const rows = [...m.members].sort((a, b) => (b === m.owner) - (a === m.owner) || displayName(state.users.get(a)).localeCompare(displayName(state.users.get(b)), 'de'));
  return h('div', { class: 'member-list' },
    rows.map((id) => {
      const u = state.users.get(id);
      const st = effectiveStatus(id);
      const row = h('div', { class: 'member-row' },
        avatar(id, { status: true, size: 34 }),
        h('div', { class: 'mr-text' },
          h('div', { class: 'mr-name' }, displayName(u), id === me ? h('span', { class: 'muted' }, ' (du)') : null, id === m.owner ? h('span', { class: 'mr-crown', title: 'Hat die Gruppe erstellt' }, '👑') : null),
          h('div', { class: 'mr-sub', 'data-status-text': id }, u?.statusText ? `${u.statusEmoji ? `${u.statusEmoji} ` : ''}${u.statusText}` : STATUS_LABEL[st])),
        m.owner === me && id !== me ? iconBtn('x', { title: 'Aus der Gruppe entfernen', cls: 'mr-remove', onClick: (ev) => { ev.stopPropagation(); removeMember(e, id); } }) : null);
      row.addEventListener('click', () => openProfilePop(id, row.querySelector('.avatar'), 'left'));
      return row;
    }));
}

export function memberPanel(e) {
  const full = e.meta.members.length >= groupMax(e);
  return h('div', { class: 'group-panel' },
    h('div', { class: 'gp-head' }, groupIcon(e, 64), h('div', { class: 'gp-name' }, groupName(e)), h('div', { class: 'muted' }, `${e.meta.members.length} von ${groupMax(e)} Mitgliedern`)),
    h('div', { class: 'gp-actions' },
      h('button', { class: 'btn primary sm', disabled: full, onClick: () => openAddMembers(e) }, icon('userPlus'), 'Hinzufügen'),
      h('button', { class: 'btn sm', onClick: () => openEditGroup(e) }, icon('edit'), 'Bearbeiten')),
    h('div', { class: 'list-title', style: { margin: '18px 16px 6px' } }, `Mitglieder — ${e.meta.members.length}`),
    memberList(e),
    h('div', { style: { padding: '12px 16px 20px' } }, h('button', { class: 'btn ghost sm danger-text', onClick: () => leaveGroup(e) }, icon('logout'), 'Gruppe verlassen')));
}

export function openMembersModal(e) {
  openModal({ title: groupName(e), text: `${e.meta.members.length} von ${groupMax(e)} Mitgliedern`, body: memberPanel(e), className: 'members-modal' });
}

// ---------------------------------------------------------------- System-Nachrichten
export function systemText(m) {
  const s = m.system || {};
  const actor = h('b', null, displayName(state.users.get(m.author)));
  const names = (ids = []) => ids.map((id, i) => [i ? (i === ids.length - 1 ? ' und ' : ', ') : '', h('b', null, displayName(state.users.get(id)))]);
  switch (s.kind) {
    case 'created': return { ico: 'sparkles', text: [actor, ' hat die Gruppe', s.name ? [' „', h('b', null, s.name), '“'] : '', ' erstellt und ', names(s.targets), ' eingeladen.'] };
    case 'added': return { ico: 'userPlus', text: [actor, ' hat ', names(s.targets), ' hinzugefügt.'] };
    case 'removed': return { ico: 'userX', text: [actor, ' hat ', names(s.targets), ' entfernt.'] };
    case 'left': return { ico: 'logout', text: [actor, ' hat die Gruppe verlassen.'] };
    case 'renamed': return { ico: 'edit', text: s.name ? [actor, ' hat die Gruppe in „', h('b', null, s.name), '“ umbenannt.'] : [actor, ' hat den Gruppennamen entfernt.'] };
    case 'icon': return { ico: 'image', text: [actor, ' hat das Gruppenbild zu ', s.icon || '', ' geändert.'] };
    default: return { ico: 'info', text: [actor, ' hat etwas an der Gruppe geändert.'] };
  }
}

export function systemPreview(m) {
  const who = displayName(state.users.get(m.author));
  const s = m.system || {};
  return {
    created: `${who} hat die Gruppe erstellt`, added: `${who} hat jemanden hinzugefügt`, removed: `${who} hat jemanden entfernt`,
    left: `${who} hat die Gruppe verlassen`, renamed: `${who} hat die Gruppe umbenannt`, icon: `${who} hat das Gruppenbild geändert`,
  }[s.kind] || 'Gruppe geändert';
}

