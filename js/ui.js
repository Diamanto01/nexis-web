// Toasts, Modals, Popover und Kontextmenüs.
import { h, icon, iconBtn } from './dom.js';

// ---------------------------------------------------------------- Toasts
export function toast(message, type = 'info', timeout = 3800) {
  const host = document.getElementById('toasts');
  const el = h('div', { class: `toast ${type}` },
    icon(type === 'error' ? 'alert' : type === 'success' ? 'check' : 'info'),
    h('span', null, message));
  host.append(el);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 220);
  }, timeout);
}

// ---------------------------------------------------------------- Modals
const modalStack = [];

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (closeTopPopover()) { e.stopPropagation(); return; }
  const top = modalStack[modalStack.length - 1];
  if (top && top.dismissable) { e.stopPropagation(); top.close(); }
}, true);

/**
 * openModal({ title, text, body, actions: [{label, kind, onClick(close) -> bool|Promise}], wide, onClose })
 */
export function openModal({ title, text, body, actions = [], wide = false, onClose, dismissable = true, className = '' }) {
  const layer = document.getElementById('layer-modals');
  let closed = false;
  const errorEl = h('div', { class: 'modal-error hidden' });
  const close = () => {
    if (closed) return;
    closed = true;
    backdrop.remove();
    const i = modalStack.indexOf(handle);
    if (i >= 0) modalStack.splice(i, 1);
    if (onClose) onClose();
  };
  const setError = (msg) => {
    errorEl.textContent = msg || '';
    errorEl.classList.toggle('hidden', !msg);
  };
  const foot = actions.length ? h('div', { class: 'modal-foot' }, actions.map((a) => {
    const btn = h('button', { class: `btn ${a.kind || ''}`, type: a.submit ? 'submit' : 'button' }, a.label);
    btn.addEventListener('click', async (ev) => {
      ev.preventDefault();
      if (!a.onClick) { close(); return; }
      setError('');
      const old = btn.textContent;
      btn.disabled = true;
      try {
        const res = await a.onClick({ close, setError });
        if (res !== false) close();
      } catch (err) {
        setError(err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = old;
      }
    });
    return btn;
  })) : null;
  const modal = h('form', { class: `modal ${wide ? 'wide' : ''} ${className}`.trim(), onSubmit: (e) => { e.preventDefault(); foot?.querySelector('button[type=submit]')?.click(); } },
    (title || text) ? h('div', { class: 'modal-head' },
      title ? h('h2', null, title) : null,
      text ? h('p', null, text) : null,
      dismissable ? iconBtn('x', { title: 'Schließen', onClick: (e) => { e.preventDefault(); close(); } }) : null) : null,
    h('div', { class: 'modal-body' }, errorEl, body || null),
    foot);
  modal.querySelectorAll('.modal-body button:not([type])').forEach((b) => { b.type = 'button'; });
  const backdrop = h('div', { class: 'modal-backdrop', onMousedown: (e) => { if (e.target === backdrop && dismissable) close(); } }, modal);
  layer.append(backdrop);
  const handle = { close, dismissable, setError, el: modal };
  modalStack.push(handle);
  setTimeout(() => modal.querySelector('input, textarea')?.focus(), 30);
  return handle;
}

export function confirmModal({ title, text, confirmLabel = 'Bestätigen', danger = false }) {
  return new Promise((resolve) => {
    let result = false;
    openModal({
      title,
      text,
      actions: [
        { label: 'Abbrechen', kind: 'ghost' },
        { label: confirmLabel, kind: danger ? 'danger' : 'primary', submit: true, onClick: () => { result = true; } },
      ],
      onClose: () => resolve(result),
    });
  });
}

// ---------------------------------------------------------------- Popover
let currentPop = null;

export function closeTopPopover() {
  if (!currentPop) return false;
  currentPop.close();
  return true;
}

/** Zeigt content neben anchor (Element oder {x,y}). */
export function popover(anchor, content, { placement = 'right', className = '', onClose } = {}) {
  closeTopPopover();
  const layer = document.getElementById('layer-popovers');
  const el = h('div', { class: `popover ${className}`.trim() }, content);
  layer.append(el);
  const r = anchor instanceof Element ? anchor.getBoundingClientRect() : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y, width: 0, height: 0 };
  const pw = el.offsetWidth;
  const ph = el.offsetHeight;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let x;
  let y;
  if (placement === 'right') { x = r.right + 10; y = r.top; }
  else if (placement === 'left') { x = r.left - pw - 10; y = r.top; }
  else if (placement === 'top') { x = r.left; y = r.top - ph - 10; }
  else if (placement === 'top-end') { x = r.right - pw; y = r.top - ph - 10; }
  else { x = r.left; y = r.bottom + 8; }
  if (x + pw > vw - 10) x = Math.max(10, r.left - pw - 10);
  if (x < 10) x = 10;
  if (y + ph > vh - 10) y = vh - ph - 10;
  if (y < 44) y = 44;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;

  const onDown = (e) => { if (!el.contains(e.target) && !(anchor instanceof Element && anchor.contains(e.target))) close(); };
  const close = () => {
    el.remove();
    document.removeEventListener('mousedown', onDown, true);
    window.removeEventListener('blur', close);
    if (currentPop && currentPop.el === el) currentPop = null;
    if (onClose) onClose();
  };
  setTimeout(() => {
    document.addEventListener('mousedown', onDown, true);
    window.addEventListener('blur', close);
  }, 0);
  currentPop = { el, close };
  return currentPop;
}

/** items: [{ label, icon, onClick, danger, desc, el }] oder 'sep' */
export function menu(anchor, items, opts = {}) {
  let pop;
  const content = h('div', { class: 'menu' }, items.filter(Boolean).map((it) => {
    if (it === 'sep') return h('div', { class: 'menu-sep' });
    return h('button', {
      class: `menu-item ${it.danger ? 'danger' : ''}`,
      onClick: () => { pop.close(); it.onClick?.(); },
    },
    it.el || (it.icon ? icon(it.icon) : null),
    h('span', { class: 'mi-text' }, it.label, it.desc ? h('span', { class: 'mi-desc' }, it.desc) : null));
  }));
  pop = popover(anchor, content, { placement: 'bottom', ...opts });
  return pop;
}
