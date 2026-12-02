// Profilkarte (Popover, Seitenleiste im Chat, Vorschau in den Einstellungen).
import { api } from '../api.js';
import { h, icon, fmtDate, copyText } from '../dom.js';
import {
  state, avatar, displayName, effectiveStatus, STATUS_LABEL, statusDot, isBot, roleBadge,
} from '../state.js';
import { popover, toast } from '../ui.js';
import { openDmWith } from '../nav.js';
import { startCall } from '../call.js';

export function profileCard(userId, { actions = true, override = null } = {}) {
  const u = { ...(state.users.get(userId) || {}), ...(override || {}) };
  const isMe = state.me && userId === state.me.id;
  const social = state.social;
  const isFriend = social.friends.includes(userId) || isBot(userId);
  const since = social.since?.[userId];
  const st = effectiveStatus(userId);
  const av = avatar(userId, { status: true });
  if (override && override.avatarUrl !== undefined) {
    av.querySelector('img')?.remove();
    av.classList.toggle('has-img', !!override.avatarUrl);
    if (override.avatarUrl) av.prepend(h('img', { src: override.avatarUrl, alt: '' }));
    av.removeAttribute('data-avatar-id');
  }

  let actionRow = null;
  if (actions && !isMe) {
    if (isFriend) {
      actionRow = h('div', { class: 'pc-actions' },
        h('button', { class: 'btn primary sm', onClick: () => { closeProfilePop(); openDmWith(userId); } }, icon('message'), 'Nachricht'),
        h('button', { class: 'btn sm', onClick: () => { closeProfilePop(); startCall(userId); } }, icon('phone'), 'Anrufen'));
    } else if (social.incoming.includes(userId)) {
      actionRow = h('div', { class: 'pc-actions' },
        h('button', { class: 'btn success sm', onClick: async () => { try { await api('social.accept', userId); toast('Freundschaft angenommen!', 'success'); } catch (e) { toast(e.message, 'error'); } } }, icon('check'), 'Anfrage annehmen'));
    } else if (social.outgoing.includes(userId)) {
      actionRow = h('div', { class: 'pc-actions' }, h('button', { class: 'btn sm', disabled: true }, 'Anfrage gesendet'));
    } else if (u.username) {
      actionRow = h('div', { class: 'pc-actions' },
        h('button', { class: 'btn primary sm', onClick: async (e) => {
          e.currentTarget.disabled = true;
          try { await api('social.request', `${u.username}#${u.tag}`); toast('Freundschaftsanfrage gesendet!', 'success'); } catch (err) { toast(err.message, 'error'); }
        } }, icon('userPlus'), 'Freund hinzufügen'));
    }
  }

  const bannerA = u.accent || '#7c5cff';
  const bannerB = u.banner || null;
  if (override && override.decoration !== undefined) {
    [...av.classList].filter((c) => c.startsWith('deco')).forEach((c) => av.classList.remove(c));
    if (override.decoration && override.decoration !== 'none') av.classList.add('deco', `deco-${override.decoration}`);
  }

  return h('div', { class: 'profile-card', style: { '--accent-c': bannerA, '--banner-b': bannerB } },
    h('div', { class: `pc-banner ${bannerB ? 'custom' : ''}` }),
    h('div', { class: 'pc-avatar' }, av),
    h('div', { class: 'pc-body' },
      h('div', { class: 'pc-name' }, displayName(u), roleBadge(userId)),
      h('div', {
        class: 'pc-handle',
        title: 'Tag kopieren',
        onClick: async () => { if (await copyText(`${u.username}#${u.tag}`)) toast('Tag kopiert!', 'success', 1800); },
      }, h('span', null, u.username, h('span', { class: 'tag-num' }, `#${u.tag}`)), u.pronouns ? h('span', { class: 'pc-pronouns' }, `· ${u.pronouns}`) : null, icon('copy')),
      u.statusText || u.statusEmoji ? h('div', { class: 'pc-custom-status' }, u.statusEmoji ? h('span', { class: 'emoji' }, u.statusEmoji) : null, u.statusText || '') : null,
      h('div', { class: 'pc-status' }, h('span', { class: 'status-icon' }, statusDot(userId)), h('span', { 'data-status-text': userId }, STATUS_LABEL[st])),
      h('div', { class: 'pc-section' },
        u.bio ? [h('h4', null, 'Über mich'), h('p', null, u.bio)] : null,
        h('h4', null, 'Nexis-Mitglied seit'),
        h('p', null, u.createdAt ? fmtDate(u.createdAt) : '–'),
        isFriend && since ? [h('h4', null, 'Befreundet seit'), h('p', null, fmtDate(since))] : null),
      actionRow));
}

let pop = null;
export function closeProfilePop() { if (pop) { pop.close(); pop = null; } }

export function openProfilePop(userId, anchor, placement = 'right') {
  pop = popover(anchor, profileCard(userId), { className: 'profile-pop', placement, onClose: () => { pop = null; } });
}
