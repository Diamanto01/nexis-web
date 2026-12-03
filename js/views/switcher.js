// Schnellsuche (Strg+K): Freunde und Unterhaltungen finden.
import { h } from '../dom.js';
import { state, avatar, displayName, BOT_ID } from '../state.js';
import { openModal } from '../ui.js';
import { openDmWith, openDm } from '../nav.js';
import { groupName, groupIcon } from '../groups.js';

export function openSwitcher() {
  if (document.querySelector('.switcher')) return;
  let sel = 0;
  let items = [];
  const input = h('input', { class: 'input', placeholder: 'Wohin möchtest du?', spellcheck: 'false' });
  const list = h('div', { class: 'switcher-list' });

  const candidates = () => {
    const ids = new Set([...state.social.friends, ...[...state.dms.values()].map((e) => e.otherId), BOT_ID]);
    return [...ids].filter((id) => state.users.has(id) && id !== state.me.id);
  };

  const render = () => {
    const q = input.value.trim().toLowerCase().replace(/^@/, '');
    const groups = [...state.dms.values()].filter((e) => e.group && e.meta)
      .map((e) => ({ id: e.dmId, group: e, label: groupName(e), last: e.lastTs || 0 }))
      .filter((g) => !q || g.label.toLowerCase().includes(q));
    items = [...groups, ...candidates()
      .map((id) => ({ id, u: state.users.get(id), last: state.dms.get([state.me.id, id].sort().join('_'))?.lastTs || 0 }))
      .filter(({ u }) => !q || `${u.displayName} ${u.username}#${u.tag}`.toLowerCase().includes(q))]
      .sort((a, b) => b.last - a.last || (a.label || displayName(a.u)).localeCompare(b.label || displayName(b.u), 'de'))
      .slice(0, 12);
    sel = Math.min(sel, Math.max(0, items.length - 1));
    list.replaceChildren(...(items.length ? items.map(({ id, u, group, label }, i) => (group ? h('button', {
      type: 'button',
      class: `switcher-item ${i === sel ? 'sel' : ''}`,
      onMouseenter: () => { sel = i; render(); },
      onClick: () => go(id, true),
    }, groupIcon(group, 30), h('span', null, label), h('span', { class: 'tag-num' }, `Gruppe · ${group.meta.members.length}`)) : h('button', {
      type: 'button',
      class: `switcher-item ${i === sel ? 'sel' : ''}`,
      onMouseenter: () => { sel = i; render(); },
      onClick: () => go(id),
    }, avatar(id, { status: true }), h('span', null, displayName(u)), h('span', { class: 'tag-num' }, `${u.username}#${u.tag}`)))) : [h('div', { class: 'muted', style: { padding: '12px' } }, 'Keine Treffer. Füge neue Freunde über „Freund hinzufügen“ hinzu.')]));
  };

  const go = (id, isGroup = false) => { modal.close(); if (isGroup) openDm(id); else openDmWith(id); };

  input.addEventListener('input', () => { sel = 0; render(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(sel + 1, items.length - 1); render(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(sel - 1, 0); render(); }
    if (e.key === 'Enter') { e.preventDefault(); if (items[sel]) go(items[sel].id, !!items[sel].group); }
  });

  const modal = openModal({
    body: h('div', { class: 'switcher' }, input, list, h('div', { class: 'switcher-hint' }, '↑↓ zum Auswählen · Enter zum Öffnen · Esc zum Schließen')),
    className: 'switcher-modal',
  });
  render();
  setTimeout(() => input.focus(), 20);
}
