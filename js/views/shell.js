// App-Gerüst: Rail, Seitenleiste mit DMs, Benutzer-Panel, Hauptbereich.
import { api } from '../api.js';
import { h, icon, iconBtn, copyText, fmtDuration } from '../dom.js';
import {
  state, on, avatar, displayName, STATUS_LABEL, setPref, savePrefs, refreshBindings, ensureUsers, roleBadge,
} from '../state.js';
import { previewText } from '../dms.js';
import { navigate, openDm, openDmWith, openFriends } from '../nav.js';
import { menu, toast } from '../ui.js';
import { getCall, endCall, toggleMute, toggleDeafen, stopScreen } from '../call.js';
import { renderFriends } from './friends.js';
import { renderChat } from './chat.js';
import { openSettings } from './settings.js';
import { openSwitcher } from './switcher.js';
import { groupName, groupIcon, openCreateGroup } from '../groups.js';
import { openScreenPicker } from './callui.js';

export function renderShell(root, { onLogout }) {
  const rail = h('nav', { class: 'rail' });
  const sidebarScroll = h('div', { class: 'sidebar-scroll thin-scroll' });
  const voiceSlot = h('div');
  const userPanel = h('div', { class: 'user-panel' });
  const sidebar = h('aside', { class: 'sidebar' },
    h('div', { class: 'sidebar-top' },
      h('button', { class: 'search-btn', onClick: openSwitcher }, h('span', null, 'Unterhaltung finden'), h('span', { class: 'kbd' }, 'Strg K'))),
    sidebarScroll, voiceSlot, userPanel);
  const main = h('main', { class: 'main' });
  const bannerSlot = h('div');
  const mobileBack = h('button', { class: 'mobile-back', title: 'Zurück', onClick: () => { appEl.dataset.mobile = 'list'; } }, icon('chevronDown'));
  const appEl = h('div', { class: 'app', 'data-mobile': 'list' }, rail, sidebar,
    h('div', { class: 'main-wrap' }, bannerSlot, h('div', { class: 'main-holder' }, main, mobileBack)));
  root.replaceChildren(appEl);

  // ---------------------------------------------------------- Ankündigung (vom Admin)
  const renderBanner = () => {
    const a = state.admin.announcement;
    if (!a || !a.text || state.prefs.dismissedAnnouncement === a.id) { bannerSlot.replaceChildren(); return; }
    const by = state.users.get(a.by);
    bannerSlot.replaceChildren(h('div', { class: `announcement ${a.level || 'info'}` },
      h('span', { class: 'ann-icon' }, icon('bell')),
      h('div', { class: 'ann-text' }, h('b', null, 'Ankündigung'), by ? h('span', { class: 'muted' }, ` von ${displayName(by)}`) : null, h('div', null, a.text)),
      iconBtn('x', { title: 'Ausblenden', onClick: () => { setPref('dismissedAnnouncement', a.id); renderBanner(); } })));
  };

  // ---------------------------------------------------------- Sortierte DM-Liste
  const visibleDms = () => [...state.dms.values()]
    .filter((e) => (e.days.length || e.pending.length || e.group || (state.view.name === 'dm' && state.view.dmId === e.dmId))
      && (!state.prefs.hiddenDMs.includes(e.dmId) || e.unread || (state.view.name === 'dm' && state.view.dmId === e.dmId)))
    .sort((a, b) => (b.lastTs || 0) - (a.lastTs || 0) || (b.days[b.days.length - 1] || '').localeCompare(a.days[a.days.length - 1] || ''));

  // ---------------------------------------------------------- Rail
  const renderRail = () => {
    const homeActive = state.view.name === 'friends';
    const pending = state.social.incoming.length;
    const unreadDms = [...state.dms.values()].filter((e) => e.unread > 0).sort((a, b) => b.lastTs - a.lastTs).slice(0, 8);
    rail.replaceChildren(
      h('div', { class: `rail-item ${homeActive ? 'active' : ''}` },
        h('span', { class: 'rail-pill' }),
        h('button', { class: 'rail-btn home', title: 'Startseite – Freunde', onClick: () => openFriends() }, icon('nexis')),
        pending ? h('span', { class: 'badge rail-badge' }, pending) : null),
      unreadDms.length ? h('div', { class: 'rail-sep' }) : null,
      unreadDms.map((e) => h('div', { class: `rail-item unread ${state.view.dmId === e.dmId ? 'active' : ''}` },
        h('span', { class: 'rail-pill' }),
        h('button', { class: 'rail-btn', title: e.group ? groupName(e) : displayName(state.users.get(e.otherId)), onClick: () => openDm(e.dmId) }, e.group ? groupIcon(e, 48) : avatar(e.otherId)),
        h('span', { class: 'badge rail-badge' }, e.unread > 99 ? '99+' : e.unread))),
      h('div', { class: 'rail-sep' }),
      h('div', { class: 'rail-item' },
        h('button', { class: 'rail-btn add', title: 'Freund hinzufügen', onClick: () => navigate({ name: 'friends', tab: 'add' }) }, icon('userPlus'))),
      h('div', { class: 'rail-spacer' }));
  };

  // ---------------------------------------------------------- Seitenleiste
  const renderSidebar = () => {
    const friendsActive = state.view.name === 'friends';
    const pending = state.social.incoming.length;
    const dms = visibleDms();
    sidebarScroll.replaceChildren(
      h('button', { class: `side-item ${friendsActive ? 'active' : ''}`, onClick: () => openFriends() },
        icon('users'), 'Freunde', pending ? h('span', { class: 'badge' }, pending) : null),
      h('div', { class: 'side-section' }, 'Direktnachrichten',
        iconBtn('plus', {
          title: 'Neue Unterhaltung',
          onClick: (ev) => menu(ev.currentTarget, [
            { label: 'Neue Direktnachricht', icon: 'message', desc: 'Mit einem Freund schreiben', onClick: openSwitcher },
            { label: 'Neue Gruppe', icon: 'users', desc: 'Mit bis zu 9 Freunden', onClick: () => openCreateGroup() },
          ], { placement: 'bottom' }),
        })),
      dms.length ? dms.map((e) => {
        const active = state.view.name === 'dm' && state.view.dmId === e.dmId;
        const u = state.users.get(e.otherId);
        const who = !e.last || e.last.type === 'system' ? '' : (e.last.author === state.me.id ? 'Du: ' : (e.group ? `${displayName(state.users.get(e.last.author))}: ` : ''));
        const sub = e.last ? `${who}${previewText(e.last)}` : (e.group ? `${e.meta?.members.length || 0} Mitglieder` : '');
        return h('div', {
          class: `side-item dm-item ${active ? 'active' : ''} ${e.unread ? 'unread' : ''}`,
          role: 'button',
          onClick: () => openDm(e.dmId),
        },
        e.group ? groupIcon(e, 34) : avatar(e.otherId, { status: true }),
        h('div', { class: 'dm-text' }, e.group ? h('span', { class: 'dm-name' }, groupName(e)) : h('span', { class: 'dm-name', 'data-name-id': e.otherId }, displayName(u)), sub ? h('span', { class: 'dm-sub' }, sub) : null),
        e.unread ? h('span', { class: 'badge' }, e.unread > 99 ? '99+' : e.unread) : null,
        iconBtn('x', {
          title: 'Direktnachricht schließen',
          cls: 'dm-close',
          onClick: (ev) => {
            ev.stopPropagation();
            if (!state.prefs.hiddenDMs.includes(e.dmId)) state.prefs.hiddenDMs.push(e.dmId);
            savePrefs();
            if (active) openFriends();
            else renderSidebar();
          },
        }));
      }) : h('div', { class: 'dm-empty' }, 'Noch keine Unterhaltungen. Öffne einen Freund oder drücke ', h('span', { class: 'kbd' }, 'Strg K'), '.'));
  };

  // ---------------------------------------------------------- Sprachleiste
  let voiceTimer = null;
  const renderVoice = () => {
    clearInterval(voiceTimer);
    const c = getCall();
    if (!c) { voiceSlot.replaceChildren(); return; }
    const connected = c.status === 'connected';
    const sub = h('div', { class: 'vb-sub', onClick: () => openDmWith(c.peerId) }, displayName(state.users.get(c.peerId)));
    const title = h('div', { class: 'vb-title' }, icon(connected ? 'wave' : 'phone'),
      connected ? 'Sprachverbindung' : c.status === 'outgoing' ? 'Ruft an…' : 'Verbinde…');
    const time = h('span', { class: 'muted', style: { fontWeight: '500', fontSize: '12px' } });
    if (connected) {
      title.append(time);
      const tick = () => { time.textContent = ` · ${fmtDuration((Date.now() - c.startedAt) / 1000)}`; };
      tick();
      voiceTimer = setInterval(tick, 1000);
    }
    voiceSlot.replaceChildren(h('div', { class: `voice-bar ${connected ? '' : 'connecting'}` },
      h('div', { class: 'vb-text' }, title, sub),
      connected ? iconBtn(c.flags.screen ? 'monitorOff' : 'monitorUp', { title: c.flags.screen ? 'Übertragung beenden' : 'Bildschirm teilen', onClick: () => (c.flags.screen ? stopScreen() : openScreenPicker()) }) : null,
      iconBtn('phoneOff', { title: 'Auflegen', cls: 'hang', onClick: () => endCall('local') })));
  };

  // ---------------------------------------------------------- Benutzer-Panel
  const statusMenu = (anchor) => {
    const item = (s, desc) => ({
      label: STATUS_LABEL[s],
      desc,
      el: h('span', { class: 'status-icon' }, h('span', { class: `status-dot status-${s}` })),
      onClick: async () => {
        setPref('status', s);
        refreshBindings('status', state.me.id);
        try { await api('me.status', s); } catch (e) { toast(e.message, 'error'); }
      },
    });
    menu(anchor, [
      item('online'),
      item('idle'),
      item('dnd', 'Keine Töne und Benachrichtigungen'),
      item('invisible', 'Du erscheinst offline'),
      'sep',
      { label: 'Tag kopieren', icon: 'copy', onClick: async () => { if (await copyText(`${state.me.username}#${state.me.tag}`)) toast('Tag kopiert!', 'success', 1800); } },
      { label: 'Profil bearbeiten', icon: 'edit', onClick: () => openSettings('profile', { onLogout }) },
      'sep',
      { label: 'Abmelden', icon: 'logout', danger: true, onClick: onLogout },
    ], { placement: 'top' });
  };

  const renderUserPanel = () => {
    const me = state.me;
    const c = getCall();
    const muted = c ? !c.flags.mic : state.prefs.selfMute || state.prefs.selfDeaf;
    const deaf = c ? c.flags.deaf : state.prefs.selfDeaf;
    const chip = h('button', { class: 'user-chip', onClick: (e) => statusMenu(e.currentTarget) },
      avatar(me.id, { status: true }),
      h('div', { class: 'uc-text' },
        h('span', { class: 'uc-name', 'data-name-id': me.id }, displayName(me)),
        h('span', { class: 'uc-sub' }, `${me.username}#${me.tag}`)));
    userPanel.replaceChildren(chip,
      iconBtn(muted ? 'micOff' : 'mic', { title: muted ? 'Stummschaltung aufheben' : 'Stummschalten', cls: muted ? 'danger-on' : '', onClick: toggleMute }),
      iconBtn(deaf ? 'headphonesOff' : 'headphones', { title: deaf ? 'Ton an' : 'Ton aus', cls: deaf ? 'danger-on' : '', onClick: toggleDeafen }),
      iconBtn('settings', { title: 'Benutzereinstellungen', onClick: () => openSettings('account', { onLogout }) }));
  };

  // ---------------------------------------------------------- Hauptbereich
  let cleanupMain = null;
  let mainKey = '';
  const renderMain = () => {
    const v = state.view;
    const key = v.name === 'dm' ? `dm:${v.dmId}` : `friends:${v.tab}`;
    if (key === mainKey) return;
    mainKey = key;
    if (cleanupMain) cleanupMain();
    cleanupMain = v.name === 'dm' ? renderChat(main, v.dmId) : renderFriends(main, v.tab || 'online');
  };

  const renderAll = () => { renderRail(); renderSidebar(); renderMain(); };
  renderAll();
  renderVoice();
  renderUserPanel();
  renderBanner();
  ensureUsers([state.admin.announcement?.by].filter(Boolean)).then(renderBanner);

  const offs = [
    on('view', () => { renderAll(); appEl.dataset.mobile = 'main'; }),
    on('admin', () => { renderBanner(); renderUserPanel(); ensureUsers([state.admin.announcement?.by].filter(Boolean)).then(renderBanner); }),
    on('dm', () => { renderSidebar(); renderRail(); }),
    on('unread', () => { renderSidebar(); renderRail(); }),
    on('social', () => { renderSidebar(); renderRail(); }),
    on('users', () => { renderSidebar(); renderRail(); }),
    on('group', () => { renderSidebar(); renderRail(); }),
    on('user', (id) => { if (id === state.me.id) renderUserPanel(); }),
    on('call', () => { renderVoice(); renderUserPanel(); }),
    on('prefs', (k) => { if (k === 'selfMute' || k === 'selfDeaf' || k === 'status') renderUserPanel(); }),
  ];

  const onKey = (e) => {
    if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); openSwitcher(); }
    if (e.ctrlKey && e.key === ',') { e.preventDefault(); openSettings('account', { onLogout }); }
  };
  document.addEventListener('keydown', onKey);

  return () => {
    offs.forEach((off) => off());
    document.removeEventListener('keydown', onKey);
    clearInterval(voiceTimer);
    if (cleanupMain) cleanupMain();
  };
}
