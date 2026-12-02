// Schnellsuche (Strg+K): Freunde und Unterhaltungen finden.
import { h } from '../dom.js';
import { state, avatar, displayName, BOT_ID } from '../state.js';
import { openModal } from '../ui.js';
import { openDmWith } from '../nav.js';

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
    items = candidates()
      .map((id) => ({ id, u: state.users.get(id), last: state.dms.get([state.me.id, id].sort().join('_'))?.lastTs || 0 }))
      .filter(({ u }) => !q || `${u.displayName} ${u.username}#${u.tag}`.toLowerCase().includes(q))
      .sort((a, b) => b.last - a.last || displayName(a.u).localeCompare(displayName(b.u), 'de'))
      .slice(0, 12);
    sel = Math.min(sel, Math.max(0, items.length - 1));
    list.replaceChildren(...(items.length ? items.map(({ id, u }, i) => h('button', {
      type: 'button',
      class: `switcher-item ${i === sel ? 'sel' : ''}`,
      onMouseenter: () => { sel = i; render(); },
      onClick: () => go(id),
    }, avatar(id, { status: true }), h('span', null, displayName(u)), h('span', { class: 'tag-num' }, `${u.username}#${u.tag}`))) : [h('div', { class: 'muted', style: { padding: '12px' } }, 'Keine Treffer. Füge neue Freunde über „Freund hinzufügen“ hinzu.')]));
  };

  const go = (id) => { modal.close(); openDmWith(id); };

  input.addEventListener('input', () => { sel = 0; render(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(sel + 1, items.length - 1); render(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(sel - 1, 0); render(); }
    if (e.key === 'Enter') { e.preventDefault(); if (items[sel]) go(items[sel].id); }
  });

  const modal = openModal({
    body: h('div', { class: 'switcher' }, input, list, h('div', { class: 'switcher-hint' }, '↑↓ zum Auswählen · Enter zum Öffnen · Esc zum Schließen')),
    className: 'switcher-modal',
  });
  render();
  setTimeout(() => input.focus(), 20);
}
