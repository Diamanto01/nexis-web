// Anruf-Oberfläche: Panel im Chat, eingehender Anruf, Bildschirm-Auswahl.
import { api } from '../api.js';
import { h, icon, iconBtn, fmtDuration, spinner } from '../dom.js';
import { state, on, avatar, displayName, isWeb } from '../state.js';
import { openModal, toast } from '../ui.js';
import {
  getCall, getRinging, videos, acceptCall, declineCall, endCall,
  toggleMute, toggleDeafen, toggleCamera, shareScreen, stopScreen,
} from '../call.js';

function ctrl(name, { tip, cls = '', onClick }) {
  return h('button', { class: `ctrl-btn ${cls}`.trim(), 'data-tip': tip, 'aria-label': tip, onClick }, icon(name));
}

function attachVideo(el) {
  if (el.srcObject) el.play().catch(() => {});
  return el;
}

function fullscreenBtn(target) {
  return iconBtn('maximize', {
    title: 'Vollbild',
    cls: 'tile-full',
    onClick: (e) => { e.stopPropagation(); target.requestFullscreen?.().catch(() => {}); },
  });
}

export function renderCallPanel(slot, peerId) {
  const panel = h('div', { class: 'call-panel' });
  slot.replaceChildren(panel);
  let expanded = false;
  let timerEl = null;

  const tile = ({ userId, speakingKey, video, mic, deaf, label, big = false, ringing = false }) => {
    const u = state.users.get(userId);
    const hasVideo = !!video;
    const t = h('div', {
      class: `call-tile ${big ? 'big' : ''} ${hasVideo ? 'has-video' : ''}`,
      'data-speaking': speakingKey || null,
      style: { '--accent-c': u?.accent || '#7c5cff' },
    },
    hasVideo ? null : h('div', { class: 'tile-bg' }),
    ringing ? [h('span', { class: 'ringing-ring' }), h('span', { class: 'ringing-ring r2' }), h('span', { class: 'ringing-ring r3' })] : null,
    hasVideo ? attachVideo(video) : avatar(userId),
    h('div', { class: 'tile-name' }, label || displayName(u), !mic ? icon('micOff') : null, deaf ? icon('headphonesOff') : null),
    hasVideo ? fullscreenBtn(video) : null);
    const c = getCall();
    if (speakingKey && c?.speaking[speakingKey]) t.classList.add('speaking');
    t.addEventListener('dblclick', () => { if (hasVideo) video.requestFullscreen?.().catch(() => {}); });
    return t;
  };

  const render = () => {
    const c = getCall();
    if (!c || c.peerId !== peerId) return;
    const meId = state.me.id;
    const remoteScreen = c.status === 'connected' && c.remote.screen;
    const statusText = {
      outgoing: 'Klingelt…',
      connecting: 'Verbinde…',
      connected: 'Verbunden',
    }[c.status] || '';

    const meTile = tile({ userId: meId, speakingKey: 'local', video: c.flags.cam ? videos.localCam : null, mic: c.flags.mic, deaf: c.flags.deaf, label: 'Du' });
    const peerTile = tile({
      userId: peerId,
      speakingKey: 'remote',
      video: c.status === 'connected' && c.remote.cam ? videos.remoteCam : null,
      mic: c.status !== 'connected' || c.remote.mic,
      deaf: c.status === 'connected' && c.remote.deaf,
      ringing: c.status === 'outgoing',
    });

    let stage;
    if (remoteScreen) {
      const screenTile = h('div', { class: 'call-tile big has-video' }, attachVideo(videos.remoteScreen),
        h('div', { class: 'tile-name' }, icon('monitor'), `${displayName(state.users.get(peerId))} teilt den Bildschirm`),
        fullscreenBtn(videos.remoteScreen));
      screenTile.addEventListener('dblclick', () => videos.remoteScreen.requestFullscreen?.().catch(() => {}));
      stage = h('div', { class: 'call-stage with-screen' }, h('div', { class: 'stage-main' }, screenTile), h('div', { class: 'stage-side' }, peerTile, meTile));
    } else if (c.flags.screen) {
      const myScreen = h('div', { class: 'call-tile has-video' }, attachVideo(videos.localScreen), h('div', { class: 'tile-name' }, icon('monitor'), 'Dein Bildschirm'));
      stage = h('div', { class: 'call-stage' }, peerTile, meTile, myScreen);
    } else {
      stage = h('div', { class: 'call-stage' }, peerTile, meTile);
    }

    timerEl = h('span', { class: 'call-timer' }, c.startedAt ? fmtDuration((Date.now() - c.startedAt) / 1000) : '');
    const top = h('div', { class: 'call-top' },
      h('span', { class: `call-state ${c.status === 'connected' ? '' : 'wait'}` }, h('span', { class: 'dot' }), statusText),
      timerEl,
      iconBtn(expanded ? 'minimize' : 'maximize', { title: expanded ? 'Verkleinern' : 'Vergrößern', onClick: () => { expanded = !expanded; panel.classList.toggle('expanded', expanded); render(); } }));

    const connected = c.status === 'connected';
    const controls = h('div', { class: 'call-controls' },
      ctrl(c.flags.mic ? 'mic' : 'micOff', { tip: c.flags.mic ? 'Stummschalten' : 'Stummschaltung aufheben', cls: c.flags.mic ? '' : 'off', onClick: toggleMute }),
      ctrl(c.flags.deaf ? 'headphonesOff' : 'headphones', { tip: c.flags.deaf ? 'Ton an' : 'Ton aus', cls: c.flags.deaf ? 'off' : '', onClick: toggleDeafen }),
      ctrl(c.flags.cam ? 'video' : 'videoOff', { tip: c.flags.cam ? 'Kamera aus' : 'Kamera an', cls: c.flags.cam ? 'on' : '', onClick: () => { if (!c.pc && !c.bot) { toast('Einen Moment – der Anruf wird noch aufgebaut.'); return; } toggleCamera(); } }),
      ctrl(c.flags.screen ? 'monitorOff' : 'monitorUp', {
        tip: c.flags.screen ? 'Bildschirmübertragung beenden' : 'Bildschirm teilen',
        cls: c.flags.screen ? 'on' : '',
        onClick: () => {
          if (c.flags.screen) { stopScreen(); return; }
          if (!connected) { toast('Bildschirm teilen geht, sobald der Anruf verbunden ist.'); return; }
          openScreenPicker();
        },
      }),
      ctrl('phoneOff', { tip: 'Auflegen', cls: 'hang', onClick: () => endCall('local') }));

    panel.replaceChildren(top, stage, controls);
  };

  render();
  const timer = setInterval(() => {
    const c = getCall();
    if (timerEl && c?.startedAt) timerEl.textContent = fmtDuration((Date.now() - c.startedAt) / 1000);
  }, 1000);
  const offs = [on('call', render), on('user', render)];
  return () => { clearInterval(timer); offs.forEach((off) => off()); };
}

// ---------------------------------------------------------------- Bildschirm-Auswahl
export async function openScreenPicker() {
  if (isWeb) {
    // Im Browser gibt es eine eigene Auswahl – auf Handys oft gar keine Bildschirmübertragung
    if (!navigator.mediaDevices?.getDisplayMedia) { toast('Bildschirm teilen geht auf diesem Gerät leider nicht.', 'error'); return; }
    shareScreen(null);
    return;
  }
  let selected = null;
  let tab = 'screen';
  let sources = [];
  const grid = h('div', { class: 'screen-grid' }, h('div', { class: 'row', style: { padding: '30px', justifyContent: 'center' } }, spinner(), 'Lade Bildschirme…'));
  const tabs = h('div', { class: 'tabs', style: { marginBottom: '12px' } });
  const renderTabs = () => {
    tabs.replaceChildren(
      h('button', { type: 'button', class: `tab ${tab === 'screen' ? 'active' : ''}`, onClick: () => { tab = 'screen'; renderTabs(); renderGrid(); } }, 'Bildschirme'),
      h('button', { type: 'button', class: `tab ${tab === 'window' ? 'active' : ''}`, onClick: () => { tab = 'window'; renderTabs(); renderGrid(); } }, 'Fenster'));
  };
  const renderGrid = () => {
    const list = sources.filter((s) => s.type === tab);
    if (!list.length) { grid.replaceChildren(h('div', { class: 'muted', style: { padding: '20px' } }, 'Nichts gefunden.')); return; }
    grid.replaceChildren(...list.map((s) => h('button', {
      type: 'button',
      class: `screen-item ${selected === s.id ? 'selected' : ''}`,
      onClick: () => { selected = s.id; renderGrid(); },
      onDblclick: () => { selected = s.id; modal.el.querySelector('.modal-foot .btn.primary')?.click(); },
    },
    s.thumbnail ? h('img', { class: 'thumb', src: s.thumbnail, alt: '' }) : h('div', { class: 'thumb' }),
    h('div', { class: 'si-name' }, s.icon ? h('img', { src: s.icon, alt: '' }) : icon('monitor'), s.name))));
  };
  renderTabs();
  const modal = openModal({
    title: 'Bildschirm teilen',
    text: 'Wähle aus, was dein Freund sehen soll.',
    wide: true,
    body: h('div', null, tabs, grid),
    actions: [
      { label: 'Abbrechen', kind: 'ghost' },
      {
        label: 'Live gehen',
        kind: 'primary',
        submit: true,
        onClick: async ({ setError }) => {
          if (!selected) { setError('Bitte wähle zuerst einen Bildschirm oder ein Fenster aus.'); return false; }
          await shareScreen(selected);
          return true;
        },
      },
    ],
  });
  try {
    sources = await api('screen.sources');
    renderGrid();
  } catch (e) {
    grid.replaceChildren(h('div', { class: 'muted' }, `Fehler: ${e.message}`));
  }
}

// ---------------------------------------------------------------- Eingehender Anruf
let incomingEl = null;
export function renderIncoming() {
  const d = getRinging();
  if (!d) { incomingEl?.remove(); incomingEl = null; return; }
  if (incomingEl && incomingEl.dataset.callId === d.callId) return;
  incomingEl?.remove();
  const u = state.users.get(d.caller);
  incomingEl = h('div', { class: 'incoming-call', 'data-call-id': d.callId },
    h('div', { class: 'ic-avatar' }, avatar(d.caller)),
    h('h3', { 'data-name-id': d.caller }, displayName(u)),
    h('p', null, d.video ? 'Eingehender Videoanruf…' : 'Eingehender Anruf…'),
    h('div', { class: 'call-controls' },
      ctrl('phoneOff', { tip: 'Ablehnen', cls: 'hang', onClick: declineCall }),
      ctrl('phone', { tip: 'Annehmen', cls: 'accept', onClick: () => acceptCall({ video: false }) }),
      ctrl('video', { tip: 'Mit Video annehmen', cls: 'accept', onClick: () => acceptCall({ video: true }) })));
  document.getElementById('layer-modals').append(incomingEl);
}
