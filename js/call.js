// Anrufe über WebRTC (direkte Verbindung zwischen den PCs).
// Signalisierung (Angebot/Antwort) läuft über das GitHub-Repo, danach über einen Datenkanal.
// Drei Spuren sind fest ausgehandelt: [0] Mikrofon, [1] Kamera, [2] Bildschirm.
// Kamera/Bildschirm an/aus = replaceTrack, ohne neue Aushandlung.
import { api } from './api.js';
import {
  state, emit, displayName, setPref, isBot, isWeb, BOT_ID,
} from './state.js';
import * as sounds from './sounds.js';
import { toast } from './ui.js';
import { openDmWith } from './nav.js';
import { botLogCall } from './bot.js';

const RING_TIMEOUT = 45000;
const CONNECT_TIMEOUT = 35000;
const SIGNAL_MAX_AGE = 90000;
const KINDS = ['audio', 'cam', 'screen'];

let cur = null;
let ringing = null;
let relayConfigured = false;

const audioEl = new Audio();
audioEl.autoplay = true;

function mkVideo({ mirror = false, contain = false } = {}) {
  const v = document.createElement('video');
  v.autoplay = true;
  v.playsInline = true;
  v.muted = true;
  if (mirror) v.classList.add('mirror');
  if (contain) v.classList.add('contain');
  return v;
}
export const videos = {
  localCam: mkVideo({ mirror: true }),
  remoteCam: mkVideo(),
  localScreen: mkVideo({ contain: true }),
  remoteScreen: mkVideo({ contain: true }),
};

export const getCall = () => cur;
export const getRinging = () => ringing;
const changed = () => emit('call');

// Bei jedem Anruf frisch holen: ein Admin kann jederzeit einen Relay-Server (TURN) eintragen.
async function getIce() {
  const cfg = await api('calls.config');
  relayConfigured = !!cfg.relay;
  return cfg.iceServers;
}

function waitIce(pc, ms = relayConfigured ? 6000 : 4000) {
  return new Promise((resolve) => {
    if (pc.iceGatheringState === 'complete') { resolve(); return; }
    const done = () => { clearTimeout(t); pc.removeEventListener('icegatheringstatechange', check); resolve(); };
    const check = () => { if (pc.iceGatheringState === 'complete') done(); };
    const t = setTimeout(done, ms);
    pc.addEventListener('icegatheringstatechange', check);
  });
}

// ---------------------------------------------------------------- Medien
async function getMic() {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: state.prefs.audioIn ? { ideal: state.prefs.audioIn } : undefined,
        echoCancellation: true,
        noiseSuppression: state.prefs.noiseSuppression !== false,
        autoGainControl: true,
      },
      video: false,
    });
  } catch {
    toast('Kein Mikrofon gefunden oder Zugriff verweigert – du bist stummgeschaltet.', 'error');
    return null;
  }
}

async function getCam() {
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: {
        deviceId: state.prefs.videoIn ? { ideal: state.prefs.videoIn } : undefined,
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30 },
      },
      audio: false,
    });
  } catch {
    toast('Keine Kamera gefunden oder Zugriff verweigert.', 'error');
    return null;
  }
}

export function applyOutputDevice() {
  if (state.prefs.audioOut && audioEl.setSinkId) audioEl.setSinkId(state.prefs.audioOut).catch(() => {});
}

// ---------------------------------------------------------------- Sprechanzeige
let meterCtx = null;
const meters = new Map();
let meterTimer = null;

function startMeter(key, stream) {
  try {
    if (!stream || !stream.getAudioTracks().length) return;
    if (!meterCtx) meterCtx = new AudioContext();
    stopMeter(key);
    const src = meterCtx.createMediaStreamSource(stream);
    const an = meterCtx.createAnalyser();
    an.fftSize = 512;
    src.connect(an);
    meters.set(key, { src, an, data: new Uint8Array(an.fftSize) });
    if (!meterTimer) meterTimer = setInterval(tickMeters, 120);
  } catch (e) { console.warn('[nexis] Pegel', e); }
}

function stopMeter(key) {
  const m = meters.get(key);
  if (m) { try { m.src.disconnect(); } catch { /* egal */ } meters.delete(key); }
  if (!meters.size) { clearInterval(meterTimer); meterTimer = null; }
}

function tickMeters() {
  if (!cur) return;
  for (const [key, m] of meters) {
    m.an.getByteTimeDomainData(m.data);
    let sum = 0;
    for (let i = 0; i < m.data.length; i++) { const v = (m.data[i] - 128) / 128; sum += v * v; }
    const rms = Math.sqrt(sum / m.data.length);
    let speaking = rms > 0.025;
    if (key === 'local' && (!cur.flags.mic || cur.flags.deaf)) speaking = false;
    if (key === 'remote' && (!cur.remote.mic)) speaking = false;
    if (key === 'remote' && cur.botSpeaking) speaking = true;
    if (cur.speaking[key] !== speaking) {
      cur.speaking[key] = speaking;
      document.querySelectorAll(`[data-speaking="${key}"]`).forEach((el) => el.classList.toggle('speaking', speaking));
    }
  }
}

// ---------------------------------------------------------------- Verbindung
function newCall(props) {
  return {
    id: null,
    path: null,
    status: 'outgoing',
    video: false,
    flags: { mic: !state.prefs.selfMute && !state.prefs.selfDeaf, cam: false, screen: false, deaf: !!state.prefs.selfDeaf },
    remote: { mic: true, cam: false, screen: false, deaf: false },
    local: { mic: null, cam: null, screen: null },
    speaking: { local: false, remote: false },
    timers: [],
    startedAt: 0,
    ...props,
  };
}

async function setupPeer(c) {
  const pc = new RTCPeerConnection({ iceServers: await getIce() });
  c.pc = pc;
  pc.ontrack = (ev) => {
    const kind = KINDS[pc.getTransceivers().indexOf(ev.transceiver)];
    const stream = new MediaStream([ev.track]);
    if (kind === 'audio') {
      audioEl.srcObject = stream;
      audioEl.muted = c.flags.deaf;
      applyOutputDevice();
      audioEl.play().catch(() => {});
      startMeter('remote', stream);
    } else if (kind === 'cam') videos.remoteCam.srcObject = stream;
    else if (kind === 'screen') videos.remoteScreen.srcObject = stream;
  };
  pc.onconnectionstatechange = () => {
    if (cur !== c) return;
    const s = pc.connectionState;
    if (s === 'connected') onConnected(c);
    else if (s === 'failed') failCall(c);
    else if (s === 'disconnected') {
      clearTimeout(c.lostTimer);
      c.lostTimer = setTimeout(() => { if (cur === c && pc.connectionState !== 'connected') endCall('lost'); }, 10000);
    }
  };
  return pc;
}

function setupChannel(c, dc) {
  c.dc = dc;
  dc.onopen = () => { sendState(c); onConnected(c); };
  dc.onmessage = (ev) => {
    let m;
    try { m = JSON.parse(ev.data); } catch { return; }
    if (m.t === 'state' && m.s) { c.remote = { ...c.remote, ...m.s }; changed(); }
    else if (m.t === 'bye') endCall('remote');
  };
  dc.onclose = () => { if (cur === c && c.status === 'connected') endCall('remote'); };
}

function sendState(c) {
  if (c.dc && c.dc.readyState === 'open') {
    try { c.dc.send(JSON.stringify({ t: 'state', s: { mic: c.flags.mic, cam: c.flags.cam, screen: c.flags.screen, deaf: c.flags.deaf } })); } catch { /* egal */ }
  }
}

function onConnected(c) {
  clearTimeout(c.lostTimer);
  if (cur !== c || c.status === 'connected') return;
  if (c.pc.connectionState !== 'connected') return;
  c.timers.forEach(clearTimeout);
  c.status = 'connected';
  c.startedAt = Date.now();
  sounds.stopRingback();
  sounds.join();
  if (c.role === 'caller' && c.path) api('calls.delete', c.path).catch(() => {});
  changed();
}

function senderAt(i) { return cur && cur.pc ? cur.pc.getTransceivers()[i]?.sender : null; }

// ---------------------------------------------------------------- Test-Buddy-Anruf (lokal, ohne Verbindung)
function botSpeak(c, text) {
  if (!window.speechSynthesis || cur !== c) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'de-DE';
  const voice = speechSynthesis.getVoices().find((v) => v.lang?.toLowerCase().startsWith('de'));
  if (voice) u.voice = voice;
  u.rate = 1.05;
  u.volume = c.flags.deaf ? 0 : 1;
  u.onstart = () => { c.botSpeaking = true; tickMeters(); };
  u.onend = () => { c.botSpeaking = false; };
  u.onerror = () => { c.botSpeaking = false; };
  speechSynthesis.speak(u);
}

function startBotAudio(c) {
  try {
    const ctx = new AudioContext();
    const dest = ctx.createMediaStreamDestination();
    if (c.local.mic) {
      const src = ctx.createMediaStreamSource(c.local.mic);
      const delay = ctx.createDelay(3);
      delay.delayTime.value = 1.0;
      const gain = ctx.createGain();
      gain.gain.value = 0.85;
      src.connect(delay).connect(gain).connect(dest);
      c.botGain = gain;
    }
    c.botCtx = ctx;
    audioEl.srcObject = dest.stream;
    audioEl.muted = c.flags.deaf;
    applyOutputDevice();
    audioEl.play().catch(() => {});
    startMeter('remote', dest.stream);
  } catch (e) { console.warn('[nexis] Bot-Audio', e); }
  setTimeout(() => botSpeak(c, `Hallo ${displayName(state.me)}! Ich bin Nexi, dein Test-Buddy. Sag etwas, ich spiele es dir eine Sekunde später zurück. So kannst du dein Mikrofon testen.`), 700);
}

async function startBotCall(video) {
  const c = cur = newCall({ peerId: BOT_ID, role: 'caller', status: 'outgoing', video, bot: true });
  openDmWith(BOT_ID);
  changed();
  c.local.mic = await getMic();
  if (!c.local.mic) c.flags.mic = false;
  c.local.mic?.getAudioTracks().forEach((t) => { t.enabled = c.flags.mic; });
  startMeter('local', c.local.mic);
  if (video) {
    c.local.cam = await getCam();
    c.flags.cam = !!c.local.cam;
    if (c.local.cam) videos.localCam.srcObject = c.local.cam;
  }
  if (cur !== c) return;
  sounds.startRingback();
  c.timers.push(setTimeout(() => {
    if (cur !== c) return;
    sounds.stopRingback();
    c.status = 'connected';
    c.startedAt = Date.now();
    sounds.join();
    startBotAudio(c);
    changed();
  }, 2200));
}

// ---------------------------------------------------------------- Öffentliche Aktionen
export async function startCall(peerId, { video = false } = {}) {
  if (cur) { toast('Du bist bereits in einem Anruf.'); return; }
  if (ringing) { toast('Nimm zuerst den eingehenden Anruf an oder lehne ihn ab.'); return; }
  if (isBot(peerId)) { startBotCall(video); return; }
  const c = cur = newCall({ peerId, role: 'caller', status: 'outgoing', video });
  openDmWith(peerId);
  changed();
  try {
    c.local.mic = await getMic();
    if (!c.local.mic) c.flags.mic = false;
    c.local.mic?.getAudioTracks().forEach((t) => { t.enabled = c.flags.mic; });
    startMeter('local', c.local.mic);
    if (video) {
      c.local.cam = await getCam();
      c.flags.cam = !!c.local.cam;
      if (c.local.cam) videos.localCam.srcObject = c.local.cam;
    }
    const pc = await setupPeer(c);
    pc.addTransceiver(c.local.mic?.getAudioTracks()[0] || 'audio', { direction: 'sendrecv' });
    pc.addTransceiver(c.local.cam?.getVideoTracks()[0] || 'video', { direction: 'sendrecv' });
    pc.addTransceiver('video', { direction: 'sendrecv' });
    setupChannel(c, pc.createDataChannel('nexis', { ordered: true }));
    await pc.setLocalDescription(await pc.createOffer());
    await waitIce(pc);
    if (cur !== c) return;
    const { callId, path } = await api('calls.create', peerId, {
      offer: { type: pc.localDescription.type, sdp: pc.localDescription.sdp },
      video,
    });
    c.id = callId;
    c.path = path;
    if (cur !== c) { api('calls.delete', path).catch(() => {}); return; }
    sounds.startRingback();
    c.timers.push(setTimeout(() => { if (cur === c && c.status === 'outgoing') endCall('timeout'); }, RING_TIMEOUT));
    changed();
  } catch (err) {
    console.error(err);
    toast(`Anruf konnte nicht gestartet werden: ${err.message}`, 'error');
    if (cur === c) endCall('error');
  }
}

export async function acceptCall({ video = false } = {}) {
  const d = ringing;
  if (!d) return;
  clearRinging();
  const c = cur = newCall({ id: d.callId, path: d.path, peerId: d.caller, role: 'callee', status: 'connecting', video });
  openDmWith(d.caller);
  changed();
  try {
    c.local.mic = await getMic();
    if (!c.local.mic) c.flags.mic = false;
    c.local.mic?.getAudioTracks().forEach((t) => { t.enabled = c.flags.mic; });
    startMeter('local', c.local.mic);
    if (video) {
      c.local.cam = await getCam();
      c.flags.cam = !!c.local.cam;
      if (c.local.cam) videos.localCam.srcObject = c.local.cam;
    }
    const pc = await setupPeer(c);
    pc.ondatachannel = (ev) => setupChannel(c, ev.channel);
    await pc.setRemoteDescription(d.offer);
    const tr = pc.getTransceivers();
    tr.forEach((t) => { t.direction = 'sendrecv'; });
    if (c.local.mic && tr[0]) await tr[0].sender.replaceTrack(c.local.mic.getAudioTracks()[0]);
    if (c.local.cam && tr[1]) await tr[1].sender.replaceTrack(c.local.cam.getVideoTracks()[0]);
    await pc.setLocalDescription(await pc.createAnswer());
    await waitIce(pc);
    if (cur !== c) return;
    await api('calls.update', c.path, { status: 'accepted', answer: { type: pc.localDescription.type, sdp: pc.localDescription.sdp } });
    c.timers.push(setTimeout(() => { if (cur === c && c.status !== 'connected') failCall(c); }, CONNECT_TIMEOUT));
  } catch (err) {
    console.error(err);
    toast(`Anruf konnte nicht angenommen werden: ${err.message}`, 'error');
    if (cur === c) endCall('error');
  }
}

export function declineCall() {
  const d = ringing;
  if (!d) return;
  clearRinging();
  api('calls.update', d.path, { status: 'declined' }).catch(() => {});
}

function clearRinging() {
  if (ringing) clearTimeout(ringing.timer);
  ringing = null;
  sounds.stopRing();
  changed();
}

const END_TEXT = {
  declined: 'Der Anruf wurde abgelehnt.',
  busy: 'Ist gerade in einem anderen Anruf.',
  timeout: 'Keine Antwort.',
  failed: 'Verbindung fehlgeschlagen. Eventuell blockiert eine Firewall oder der Router die direkte Verbindung.',
  lost: 'Verbindung verloren.',
};

/** Verbindung kam nicht zustande: Ursache aus den ICE-Statistiken ableiten und verständlich melden. */
async function failCall(c) {
  if (cur !== c) return;
  let msg = END_TEXT.failed;
  try {
    const stats = await c.pc.getStats();
    const local = new Set();
    const remote = new Set();
    stats.forEach((s) => {
      if (s.type === 'local-candidate') local.add(s.candidateType);
      if (s.type === 'remote-candidate') remote.add(s.candidateType);
    });
    console.warn('[nexis] Anruf fehlgeschlagen – Kandidaten lokal:', [...local], 'Gegenseite:', [...remote]);
    if (local.has('relay') || remote.has('relay')) {
      msg = 'Verbindung fehlgeschlagen – auch über den Relay-Server (TURN). Bitte die Zugangsdaten im Admin-Bereich prüfen.';
    } else {
      msg = 'Keine direkte Verbindung möglich. Sind beide Geräte im selben WLAN oder Hotspot? Viele Router blockieren das. Lösung: Ein Admin trägt unter Einstellungen → Admin-Bereich → „Anruf-Relay“ einen TURN-Server ein.';
    }
  } catch { /* Standardtext */ }
  if (cur === c) endCall('failed', msg);
}

export function endCall(reason = 'local', detail = null) {
  const c = cur;
  if (!c) return;
  cur = null;
  if (reason === 'local' && c.dc && c.dc.readyState === 'open') {
    try { c.dc.send(JSON.stringify({ t: 'bye' })); } catch { /* egal */ }
  }
  c.timers.forEach(clearTimeout);
  clearTimeout(c.lostTimer);
  sounds.stopRingback();

  // Signaldatei aufräumen bzw. Gegenseite informieren
  if (c.path && c.status !== 'connected') {
    if (c.role === 'caller') api('calls.delete', c.path).catch(() => {});
    else if (reason === 'local') api('calls.update', c.path, { status: 'ended' }).catch(() => {});
  }

  // Medien beenden
  for (const s of [c.local.mic, c.local.cam, c.local.screen]) s?.getTracks().forEach((t) => t.stop());
  try { c.pc?.close(); } catch { /* egal */ }
  audioEl.srcObject = null;
  Object.values(videos).forEach((v) => { v.srcObject = null; });
  stopMeter('local');
  stopMeter('remote');

  // Test-Buddy: lokale Audio-Kette und Sprachausgabe beenden, Eintrag im Bot-Chat
  if (c.bot) {
    try { window.speechSynthesis?.cancel(); } catch { /* egal */ }
    c.botCtx?.close().catch(() => {});
    botLogCall(c.startedAt ? Math.round((Date.now() - c.startedAt) / 1000) : 0, c.video);
  }

  // Anruf-Protokoll im Chat (schreibt nur der Anrufer)
  if (c.role === 'caller' && c.id) {
    const status = c.startedAt ? 'ended' : (reason === 'declined' ? 'declined' : 'missed');
    const duration = c.startedAt ? Math.round((Date.now() - c.startedAt) / 1000) : 0;
    api('dms.send', c.peerId, { type: 'call', call: { status, duration, video: c.video } }).catch(() => {});
  }

  if (c.startedAt) sounds.leave();
  if (detail || END_TEXT[reason]) toast(detail || END_TEXT[reason], ['failed', 'lost'].includes(reason) ? 'error' : 'info', detail ? 12000 : 5000);
  changed();
}

/** Sync-Ereignis zu einer Anruf-Datei. */
export async function onSignal(d) {
  const me = state.me?.id;
  if (!me) return;

  if (d.deleted) {
    if (ringing && ringing.callId === d.callId) clearRinging();
    if (cur && cur.id === d.callId && cur.role === 'callee' && cur.status !== 'connected'
      && (!cur.pc || cur.pc.iceConnectionState === 'new')) endCall('remote');
    return;
  }

  if (d.callee === me && d.status === 'ringing') {
    if (Date.now() - (d.createdAt || 0) > SIGNAL_MAX_AGE) return;
    if (ringing?.callId === d.callId || cur?.id === d.callId) return;
    if (cur || ringing) { api('calls.update', d.path, { status: 'busy' }).catch(() => {}); return; }
    ringing = { ...d };
    ringing.timer = setTimeout(() => { if (ringing?.callId === d.callId) clearRinging(); }, RING_TIMEOUT + 8000);
    sounds.startRing();
    api('win.flash').catch(() => {});
    if (!document.hasFocus() && state.prefs.notifications) {
      api('win.notify', { title: displayName(state.users.get(d.caller)), body: d.video ? 'Eingehender Videoanruf' : 'Eingehender Anruf' }).catch(() => {});
    }
    changed();
    return;
  }

  if (d.caller === me && cur && cur.id === d.callId && cur.role === 'caller') {
    if (d.status === 'accepted' && d.answer && !cur.answered) {
      const c = cur;
      c.answered = true;
      c.timers.forEach(clearTimeout);
      c.timers = [];
      sounds.stopRingback();
      c.status = 'connecting';
      changed();
      try { await c.pc.setRemoteDescription(d.answer); } catch (e) { console.error(e); failCall(c); return; }
      c.timers.push(setTimeout(() => { if (cur === c && c.status !== 'connected') failCall(c); }, CONNECT_TIMEOUT));
    } else if (d.status === 'declined') endCall('declined');
    else if (d.status === 'busy') endCall('busy');
    else if (d.status === 'ended') endCall('remote');
  }
}

// ---------------------------------------------------------------- Steuerung im Anruf
export function toggleMute() {
  if (!cur) {
    setPref('selfMute', !state.prefs.selfMute);
    if (!state.prefs.selfMute && state.prefs.selfDeaf) setPref('selfDeaf', false);
    sounds.toggle(!state.prefs.selfMute);
    changed();
    return;
  }
  if (!cur.local.mic && !cur.flags.mic) { toast('Kein Mikrofon verfügbar.'); return; }
  cur.flags.mic = !cur.flags.mic;
  if (cur.flags.mic && cur.flags.deaf) { cur.flags.deaf = false; audioEl.muted = false; }
  cur.local.mic?.getAudioTracks().forEach((t) => { t.enabled = cur.flags.mic; });
  setPref('selfMute', !cur.flags.mic);
  sounds.toggle(cur.flags.mic);
  sendState(cur);
  changed();
}

export function toggleDeafen() {
  if (!cur) {
    setPref('selfDeaf', !state.prefs.selfDeaf);
    sounds.toggle(!state.prefs.selfDeaf);
    changed();
    return;
  }
  cur.flags.deaf = !cur.flags.deaf;
  audioEl.muted = cur.flags.deaf;
  if (cur.bot && cur.flags.deaf) { try { window.speechSynthesis?.cancel(); } catch { /* egal */ } }
  if (cur.flags.deaf) { cur.micBeforeDeaf = cur.flags.mic; cur.flags.mic = false; }
  else cur.flags.mic = cur.micBeforeDeaf !== false && !!cur.local.mic;
  cur.local.mic?.getAudioTracks().forEach((t) => { t.enabled = cur.flags.mic; });
  setPref('selfDeaf', cur.flags.deaf);
  sounds.toggle(!cur.flags.deaf);
  sendState(cur);
  changed();
}

export async function toggleCamera() {
  const c = cur;
  if (!c || (!c.pc && !c.bot)) return;
  if (c.flags.cam) {
    c.local.cam?.getTracks().forEach((t) => t.stop());
    c.local.cam = null;
    videos.localCam.srcObject = null;
    await senderAt(1)?.replaceTrack(null);
    c.flags.cam = false;
  } else {
    const s = await getCam();
    if (!s || cur !== c) { s?.getTracks().forEach((t) => t.stop()); return; }
    c.local.cam = s;
    videos.localCam.srcObject = s;
    await senderAt(1)?.replaceTrack(s.getVideoTracks()[0]);
    c.flags.cam = true;
    if (c.bot && !c.saidCam) { c.saidCam = true; botSpeak(c, 'Oh, schicke Kamera! Ich kann dich sehen.'); }
  }
  sendState(c);
  changed();
}

export async function shareScreen(sourceId) {
  const c = cur;
  if (!c || (!c.pc && !c.bot)) return;
  try {
    if (!isWeb) await api('screen.select', sourceId);
    const s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 30, max: 60 } }, audio: false });
    if (cur !== c) { s.getTracks().forEach((t) => t.stop()); return; }
    c.local.screen?.getTracks().forEach((t) => t.stop());
    const track = s.getVideoTracks()[0];
    track.contentHint = 'detail';
    track.onended = () => { if (cur === c && c.local.screen === s) stopScreen(); };
    c.local.screen = s;
    videos.localScreen.srcObject = s;
    const sender = senderAt(2);
    await sender?.replaceTrack(track);
    try {
      const p = sender.getParameters();
      if (!p.encodings || !p.encodings.length) p.encodings = [{}];
      p.encodings[0].maxBitrate = 3500000;
      p.degradationPreference = 'maintain-resolution';
      await sender.setParameters(p);
    } catch { /* optional */ }
    c.flags.screen = true;
    if (c.bot && !c.saidScreen) { c.saidScreen = true; botSpeak(c, 'Cool, ich sehe deinen Bildschirm!'); }
    sendState(c);
    changed();
  } catch (err) {
    console.error(err);
    toast('Bildschirm konnte nicht geteilt werden.', 'error');
  }
}

export async function stopScreen() {
  const c = cur;
  if (!c) return;
  c.local.screen?.getTracks().forEach((t) => t.stop());
  c.local.screen = null;
  videos.localScreen.srcObject = null;
  await senderAt(2)?.replaceTrack(null);
  c.flags.screen = false;
  sendState(c);
  changed();
}

window.addEventListener('beforeunload', () => { if (cur) endCall('local'); });
