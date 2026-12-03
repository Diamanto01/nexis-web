// Benutzereinstellungen: Account, Profil, Sprache & Video, Benachrichtigungen, Verbindung.
import { api } from '../api.js';
import {
  h, icon, iconBtn, fmtDate, copyText, readFileAsDataUrl, loadImage, relTime,
} from '../dom.js';
import {
  state, on, emit, avatar, displayName, setPref, setUser, invalidateAvatar, getAvatarUrl, isAdminMe, roleOf, roleBadge, isWeb, isPremiumMe, PREMIUM,
} from '../state.js';
import { openModal, toast, confirmModal, menu } from '../ui.js';
import { profileCard, openProfilePop } from './profile.js';
import { applyOutputDevice } from '../call.js';
import { THEMES, UI_ACCENTS } from '../appearance.js';
import { SOUND_STYLES, message as playMessageSound } from '../sounds.js';
import { botClear } from '../bot.js';
import { getUpdateState, updateStatusText, openUpdateModal } from '../update.js';
import { renderAdmin } from './admin.js';

const DECORATIONS = [
  { id: 'none', name: 'Keiner' },
  { id: 'glow', name: 'Leuchten' },
  { id: 'rainbow', name: 'Regenbogen' },
  { id: 'neon', name: 'Neon' },
  { id: 'fire', name: 'Feuer' },
  { id: 'ice', name: 'Eis' },
];

const ACCENTS = ['#7c5cff', '#6366f1', '#22d3ee', '#2dd4bf', '#34d399', '#facc15', '#fb923c', '#f87171', '#f472b6', '#a78bfa'];

function field(label, input, hint) {
  return h('div', { class: 'field' }, h('label', { class: 'field-label' }, label), input, hint ? h('div', { class: 'field-hint' }, hint) : null);
}

function toggle(checked, onChange) {
  const input = h('input', { type: 'checkbox', checked, onChange: () => onChange(input.checked) });
  return h('label', { class: 'switch' }, input, h('span', { class: 'track' }), h('span', { class: 'knob' }));
}

let openInstance = null;

export function openSettings(section = 'account', { onLogout } = {}) {
  if (openInstance) { openInstance.show(section); return; }
  let current = section;
  let cleanupSection = null;
  const navInner = h('div', { class: 'settings-nav-inner' });
  const content = h('div', { class: 'settings-content-inner' });
  let offAdmin = null;
  const close = () => {
    if (cleanupSection) cleanupSection();
    if (offAdmin) offAdmin();
    el.remove();
    document.removeEventListener('keydown', onKey);
    openInstance = null;
  };
  const el = h('div', { class: 'settings' },
    h('div', { class: 'settings-nav thin-scroll' }, navInner),
    h('div', { class: 'settings-content' },
      h('div', { class: 'settings-close' }, iconBtn('x', { title: 'Schließen (Esc)', onClick: close }), 'ESC'),
      content));
  const onKey = (e) => {
    if (e.key === 'Escape' && !document.querySelector('.modal-backdrop') && !document.querySelector('.popover')) close();
  };
  document.addEventListener('keydown', onKey);
  document.getElementById('layer-modals').append(el);

  const sections = {
    account: ['Mein Account', renderAccount],
    premium: ['💎 Premium', renderPremium],
    profile: ['Profil', renderProfile],
    appearance: ['Darstellung', renderAppearance],
    voice: ['Sprache & Video', renderVoice],
    notifications: ['Benachrichtigungen', renderNotifications],
    connection: ['Verbindung', renderConnection],
    admin: ['Admin-Bereich', renderAdmin],
  };

  const renderNav = () => {
    const item = (id) => h('button', { class: `nav-item ${current === id ? 'active' : ''}`, onClick: () => show(id) }, sections[id][0]);
    navInner.replaceChildren(
      h('h5', null, 'Benutzereinstellungen'),
      item('account'), item('profile'),
      state.admin.premiumConfig?.enabled || roleOf(state.me.id) === 'owner' || state.admin.premium?.[state.me.id] ? item('premium') : null,
      h('div', { class: 'sep' }),
      h('h5', null, 'App-Einstellungen'),
      item('appearance'), item('voice'), item('notifications'), item('connection'),
      isAdminMe() ? [h('div', { class: 'sep' }), h('h5', null, 'Verwaltung'), h('button', { class: `nav-item admin ${current === 'admin' ? 'active' : ''}`, onClick: () => show('admin') }, 'Admin-Bereich', h('span', null, roleOf(state.me.id) === 'owner' ? '👑' : '🛡️'))] : null,
      h('div', { class: 'sep' }),
      h('button', { class: 'nav-item danger', onClick: () => { close(); onLogout?.(); } }, 'Abmelden', icon('logout')),
      h('div', { class: 'ver' }, `Nexis ${state.info?.version || ''}`));
  };

  const show = (id) => {
    current = sections[id] ? id : 'account';
    if (current === 'admin' && !isAdminMe()) current = 'account';
    if (cleanupSection) cleanupSection();
    cleanupSection = null;
    renderNav();
    content.replaceChildren(h('h1', null, sections[current][0]));
    cleanupSection = sections[current][1](content, { show, close }) || null;
    el.querySelector('.settings-content').scrollTop = 0;
  };

  offAdmin = on('admin', () => { if (current === 'admin' && !isAdminMe()) show('account'); else renderNav(); });
  openInstance = { show, close };
  show(current);
}

// ---------------------------------------------------------------- Mein Account
function renderAccount(root, { show }) {
  const body = h('div');
  root.append(body);
  const render = () => {
    const me = state.me;
    const fieldRow = (label, value, button) => h('div', { class: 'ac-field' },
      h('div', { class: 'acf-text' }, h('div', { class: 'acf-label' }, label), h('div', { class: 'acf-value' }, value)), button || null);
    body.replaceChildren(
      h('div', { class: 'account-card', style: { '--accent-c': me.accent } },
        h('div', { class: 'ac-banner' }),
        h('div', { class: 'ac-head' },
          h('div', { class: 'avatar-wrap' }, avatar(me.id, { status: true })),
          h('div', { class: 'ac-name' }, displayName(me), ' ', h('span', { class: 'tag-num' }, `${me.username}#${me.tag}`), roleBadge(me.id)),
          h('button', { class: 'btn primary sm', onClick: () => show('profile') }, 'Profil bearbeiten')),
        h('div', { class: 'ac-fields' },
          fieldRow('Anzeigename', me.displayName || h('span', { class: 'muted' }, 'Nicht festgelegt'), h('button', { class: 'btn sm', onClick: () => show('profile') }, 'Bearbeiten')),
          fieldRow('Benutzername', [me.username, h('span', { class: 'tag-num' }, `#${me.tag}`)], h('button', { class: 'btn sm', onClick: changeUsername }, 'Bearbeiten')),
          fieldRow('Nexis-Tag (zum Hinzufügen)', `${me.username}#${me.tag}`, h('button', { class: 'btn sm', onClick: async () => { if (await copyText(`${me.username}#${me.tag}`)) toast('Tag kopiert!', 'success', 1800); } }, icon('copy'), 'Kopieren')),
          fieldRow('Nutzer-ID', me.id, h('button', { class: 'btn sm', onClick: async () => { if (await copyText(me.id)) toast('ID kopiert!', 'success', 1800); } }, icon('copy'))),
          fieldRow('Mitglied seit', me.createdAt ? fmtDate(me.createdAt) : '–'),
          fieldRow('Rolle', { owner: '👑 Besitzer (alle Rechte)', admin: '🛡️ Admin', user: 'Mitglied' }[roleOf(me.id)]),
          fieldRow('Freunde', String(state.social.friends.length)))),
      !state.admin.roles.owner ? h('div', { class: 'settings-card claim-card' },
        h('div', { class: 'setting-row' },
          h('div', { class: 'sr-text' }, h('div', { class: 'sr-title' }, '👑 Noch kein Besitzer festgelegt'), h('div', { class: 'sr-desc' }, 'Der Besitzer hat alle Admin-Rechte und kann weitere Admins ernennen. Nur der Erste, der das macht, wird Besitzer.')),
          h('button', {
            class: 'btn primary sm',
            onClick: async () => {
              const ok = await confirmModal({ title: 'Besitzer werden?', text: 'Du bekommst alle Admin-Rechte für Nexis. Das kann danach nur über das GitHub-Repo geändert werden.', confirmLabel: 'Besitzer werden' });
              if (!ok) return;
              try { await api('admin.claim'); toast('Du bist jetzt Besitzer von Nexis! 👑', 'success'); } catch (e) { toast(e.message, 'error'); }
            },
          }, 'Besitzer werden'))) : null,
      h('h3', null, 'Passwort und Sicherheit'),
      h('div', { class: 'settings-card' },
        h('div', { class: 'setting-row' },
          h('div', { class: 'sr-text' }, h('div', { class: 'sr-title' }, 'Passwort'), h('div', { class: 'sr-desc' }, 'Wird nur als scrypt-Hash im Repo gespeichert.')),
          h('button', { class: 'btn primary sm', onClick: changePassword }, icon('key'), 'Passwort ändern')),
        h('div', { class: 'setting-row' },
          h('div', { class: 'sr-text' }, h('div', { class: 'sr-title' }, 'Gespeichert in'), h('div', { class: 'sr-desc' }, state.info?.label || '–')),
          icon('github'))));
  };
  render();
  const offs = [on('user', (id) => { if (id === state.me.id) render(); }), on('admin', render)];
  return () => offs.forEach((off) => off());
}

function changeUsername() {
  const name = h('input', { class: 'input', value: state.me.username, maxlength: '24', spellcheck: 'false' });
  const pw = h('input', { class: 'input', type: 'password', autocomplete: 'current-password' });
  openModal({
    title: 'Benutzernamen ändern',
    text: 'Gib einen neuen Benutzernamen und dein aktuelles Passwort ein. Wenn dein Tag mit dem neuen Namen schon vergeben ist, bekommst du einen neuen.',
    body: h('div', null, field('Benutzername', name), field('Aktuelles Passwort', pw)),
    actions: [
      { label: 'Abbrechen', kind: 'ghost' },
      {
        label: 'Fertig',
        kind: 'primary',
        submit: true,
        onClick: async () => {
          const u = await api('me.username', name.value, pw.value);
          setUser(u);
          toast(`Dein neuer Tag: ${u.username}#${u.tag}`, 'success', 5000);
        },
      },
    ],
  });
}

function changePassword() {
  const oldPw = h('input', { class: 'input', type: 'password', autocomplete: 'current-password' });
  const newPw = h('input', { class: 'input', type: 'password', autocomplete: 'new-password' });
  const newPw2 = h('input', { class: 'input', type: 'password', autocomplete: 'new-password' });
  openModal({
    title: 'Passwort ändern',
    text: 'Gib dein aktuelles und ein neues Passwort (mind. 6 Zeichen) ein.',
    body: h('div', null, field('Aktuelles Passwort', oldPw), field('Neues Passwort', newPw), field('Neues Passwort bestätigen', newPw2)),
    actions: [
      { label: 'Abbrechen', kind: 'ghost' },
      {
        label: 'Fertig',
        kind: 'primary',
        submit: true,
        onClick: async () => {
          if (newPw.value !== newPw2.value) throw new Error('Die neuen Passwörter stimmen nicht überein.');
          await api('me.password', oldPw.value, newPw.value);
          toast('Passwort geändert.', 'success');
        },
      },
    ],
  });
}

// ---------------------------------------------------------------- Profil
async function makeAvatarDataUrl(file) {
  const src = await readFileAsDataUrl(file);
  const img = await loadImage(src);
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const s = Math.min(img.naturalWidth, img.naturalHeight);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, size, size);
  return canvas.toDataURL('image/png');
}

function renderProfile(root) {
  const me = state.me;
  const FIELDS = ['displayName', 'bio', 'accent', 'banner', 'pronouns', 'statusText', 'statusEmoji', 'decoration'];
  const fromUser = () => ({
    displayName: state.me.displayName || '',
    bio: state.me.bio || '',
    accent: state.me.accent,
    banner: state.me.banner || '',
    pronouns: state.me.pronouns || '',
    statusText: state.me.statusText || '',
    statusEmoji: state.me.statusEmoji || '',
    decoration: state.me.decoration || 'none',
  });
  let draft = fromUser();
  const preview = h('div', { class: 'preview' });
  const saveSlot = h('div');
  const dirty = () => { const u = fromUser(); return FIELDS.some((k) => draft[k] !== u[k]); };

  const renderPreview = () => {
    preview.replaceChildren(h('div', { class: 'label' }, 'Vorschau'), profileCard(me.id, { actions: false, override: { ...draft } }));
  };
  const inputs = {};
  const syncInputs = () => {
    for (const k of ['displayName', 'bio', 'pronouns', 'statusText', 'statusEmoji']) if (inputs[k]) inputs[k].value = draft[k];
    renderSwatches();
    renderBannerSwatches();
    renderDecorations();
    count();
  };
  const renderSave = () => {
    if (!dirty()) { saveSlot.replaceChildren(); return; }
    const save = h('button', { class: 'btn success sm' }, 'Änderungen speichern');
    save.addEventListener('click', async () => {
      save.disabled = true;
      try {
        const u = await api('me.update', { ...draft });
        setUser(u);
        toast('Profil gespeichert!', 'success');
        renderSave();
      } catch (e) { toast(e.message, 'error'); save.disabled = false; }
    });
    saveSlot.replaceChildren(h('div', { class: 'save-bar' }, h('span', null, 'Achtung – du hast ungespeicherte Änderungen!'),
      h('button', { class: 'btn ghost sm', onClick: () => { draft = fromUser(); syncInputs(); renderPreview(); renderSave(); } }, 'Zurücksetzen'),
      save));
  };
  const update = () => { renderPreview(); renderSave(); };
  const textInput = (key, props) => {
    const el = h('input', { class: 'input', value: draft[key], ...props, onInput: (e) => { draft[key] = e.target.value; update(); } });
    inputs[key] = el;
    return el;
  };

  const nameIn = textInput('displayName', { maxlength: '32', placeholder: me.username });
  const pronounsIn = textInput('pronouns', { maxlength: '24', placeholder: 'z. B. er/ihm, sie/ihr' });
  const emojiIn = textInput('statusEmoji', { maxlength: '8', placeholder: '🎮', class: 'input emoji-input' });
  const statusIn = textInput('statusText', { maxlength: '64', placeholder: 'Was machst du gerade?' });
  const bioIn = h('textarea', { class: 'textarea', maxlength: '190', placeholder: 'Erzähl etwas über dich…', onInput: (e) => { draft.bio = e.target.value; count(); update(); } });
  bioIn.value = draft.bio;
  inputs.bio = bioIn;
  const counter = h('div', { class: 'char-count' });
  const count = () => { counter.textContent = `${190 - bioIn.value.length}`; };
  count();
  const quickEmojis = ['🎮', '🎧', '📚', '💻', '😴', '🍕', '⚽', '🎬', '✨', '🔥'];

  const swatches = h('div', { class: 'swatches' });
  const renderSwatches = () => {
    const custom = h('input', { type: 'color', value: draft.accent, onInput: (e) => { draft.accent = e.target.value; renderSwatches(); update(); } });
    swatches.replaceChildren(
      ...ACCENTS.map((c) => h('button', { class: `swatch ${draft.accent === c ? 'sel' : ''}`, style: { background: c }, title: c, onClick: () => { draft.accent = c; renderSwatches(); update(); } })),
      h('label', { class: `swatch custom ${ACCENTS.includes(draft.accent) ? '' : 'sel'}`, title: 'Eigene Farbe' }, custom));
  };
  renderSwatches();

  const bannerSwatches = h('div', { class: 'swatches' });
  const renderBannerSwatches = () => {
    const custom = h('input', { type: 'color', value: draft.banner || '#22d3ee', onInput: (e) => { draft.banner = e.target.value; renderBannerSwatches(); update(); } });
    bannerSwatches.replaceChildren(
      h('button', { class: `swatch auto ${!draft.banner ? 'sel' : ''}`, title: 'Automatisch (aus Profilfarbe)', onClick: () => { draft.banner = ''; renderBannerSwatches(); update(); } }, 'A'),
      ...ACCENTS.map((c) => h('button', { class: `swatch ${draft.banner === c ? 'sel' : ''}`, style: { background: c }, title: c, onClick: () => { draft.banner = c; renderBannerSwatches(); update(); } })),
      h('label', { class: `swatch custom ${draft.banner && !ACCENTS.includes(draft.banner) ? 'sel' : ''}`, title: 'Eigene Farbe' }, custom));
  };
  renderBannerSwatches();

  const decoGrid = h('div', { class: 'deco-grid' });
  const renderDecorations = () => {
    decoGrid.replaceChildren(...DECORATIONS.map((d) => {
      const av = avatar(me.id, { size: 48 });
      av.removeAttribute('data-avatar-id');
      [...av.classList].filter((c) => c.startsWith('deco')).forEach((c) => av.classList.remove(c));
      if (d.id !== 'none') av.classList.add('deco', `deco-${d.id}`);
      const locked = PREMIUM.decorations.includes(d.id) && !isPremiumMe();
      return h('button', {
        class: `deco-item ${draft.decoration === d.id ? 'sel' : ''} ${locked ? 'locked' : ''}`,
        title: locked ? 'Nur mit 💎 Premium' : null,
        onClick: () => {
          if (locked) { toast('Dieser Effekt gibt es mit 💎 Premium.'); return; }
          draft.decoration = d.id; renderDecorations(); update();
        },
      }, av, h('span', null, d.name, locked ? ' 💎' : ''));
    }));
  };
  renderDecorations();

  const fileIn = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', class: 'hidden' });
  fileIn.addEventListener('change', async () => {
    const file = fileIn.files[0];
    fileIn.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { toast('Das Bild ist zu groß (max. 10 MB).', 'error'); return; }
    try {
      const dataUrl = await makeAvatarDataUrl(file);
      toast('Profilbild wird hochgeladen…');
      await api('me.avatar', dataUrl);
      invalidateAvatar(me.id);
      await getAvatarUrl(me.id, true);
      toast('Profilbild aktualisiert!', 'success');
      renderPreview();
      renderDecorations();
    } catch (e) { toast(e.message || 'Bild konnte nicht verarbeitet werden.', 'error'); }
  });
  const removeAvatar = async () => {
    try {
      await api('me.avatar', null);
      invalidateAvatar(me.id);
      toast('Profilbild entfernt.', 'success');
      renderPreview();
      renderDecorations();
    } catch (e) { toast(e.message, 'error'); }
  };

  root.append(h('div', { class: 'profile-editor' },
    h('div', null,
      field('Anzeigename', nameIn, 'So sehen dich andere. Leer lassen = Benutzername.'),
      field('Pronomen', pronounsIn),
      field('Eigener Status', h('div', null,
        h('div', { class: 'row' }, emojiIn, statusIn),
        h('div', { class: 'quick-emojis' }, quickEmojis.map((em) => h('button', { onClick: () => { draft.statusEmoji = em; emojiIn.value = em; update(); } }, em)),
          h('button', { class: 'clear', onClick: () => { draft.statusEmoji = ''; draft.statusText = ''; emojiIn.value = ''; statusIn.value = ''; update(); } }, 'Leeren'))),
      'Wird Freunden in der Liste, im Chat und auf deinem Profil angezeigt.'),
      field('Profilbild', h('div', { class: 'row' },
        h('button', { class: 'btn primary sm', onClick: () => fileIn.click() }, icon('image'), 'Bild hochladen'),
        h('button', { class: 'btn ghost sm', onClick: removeAvatar }, 'Entfernen'), fileIn)),
      field('Avatar-Effekt', decoGrid, 'Ein leuchtender Rahmen um dein Profilbild – sehen alle.'),
      field('Profilfarbe', swatches),
      field('Bannerfarbe', bannerSwatches, '„A“ = Verlauf aus deiner Profilfarbe.'),
      field('Über mich', h('div', null, bioIn, counter)),
      saveSlot),
    preview));
  renderPreview();
  return () => {};
}

// ---------------------------------------------------------------- 💎 Premium
function renderPremium(root) {
  const body = h('div');
  root.append(body);
  const render = () => {
    const cfg = state.admin.premiumConfig || {};
    const mine = state.admin.premium?.[state.me.id];
    const owner = roleOf(state.me.id) === 'owner';
    const req = state.admin.myPremiumRequest;
    const price = String(cfg.price || '2').replace('.', ',');
    const perks = [
      ['💎', 'Premium-Abzeichen', 'Alle sehen das 💎 neben deinem Namen.'],
      ['🌙', 'Themes „Violet Eclipse“ & „Crimson Clock“', 'Blutmond, violettes Leuchten, Funken und Klingen-Hiebe – oder Rot & Gold mit drehender Uhr.'],
      ['🌈', 'Besondere Avatar-Effekte', 'Regenbogen, Neon, Feuer und Eis.'],
      ['📎', `Uploads bis ${PREMIUM.uploadMB} MB`, `statt ${PREMIUM.freeUploadMB} MB pro Datei.`],
      ['👥', 'Große Gruppen', `Gruppen mit bis zu ${PREMIUM.groupMax} statt ${PREMIUM.freeGroupMax} Mitgliedern.`],
      ['💜', 'Du unterstützt Nexis', 'Danke, dass du dabei bist!'],
    ];
    let sub;
    if (owner) sub = 'Als Besitzer hast du automatisch alle Premium-Vorteile.';
    else if (mine) sub = `Aktiv seit ${fmtDate(mine.since)} – danke für deine Unterstützung! 💜`;
    else if (cfg.enabled) sub = `Einmalig ${price} € – danach für immer freigeschaltet.`;
    else sub = 'Premium ist gerade nicht verfügbar.';

    let action = null;
    if (!owner && !mine && cfg.enabled && cfg.paypal) {
      const tag = `${state.me.username}#${state.me.tag}`;
      const payUrl = `${cfg.paypal}/${cfg.price}EUR`;
      action = h('div', { class: 'settings-card premium-steps' },
        h('div', { class: 'p-step' }, h('span', { class: 'p-num' }, '1'), h('div', { class: 'grow' },
          h('div', { class: 'sr-title' }, `${price} € über PayPal bezahlen`),
          h('div', { class: 'sr-desc' }, 'Schreib bei PayPal als Nachricht deinen Nexis-Tag, damit der Besitzer weiß, von wem die Zahlung ist: ', h('b', null, tag)),
          h('div', { class: 'row wrap', style: { marginTop: '10px' } },
            h('button', { class: 'btn primary sm paypal-btn', onClick: () => api('shell.open', payUrl) }, icon('link'), `Mit PayPal bezahlen (${price} €)`),
            h('button', { class: 'btn sm', onClick: async () => { if (await copyText(tag)) toast('Tag kopiert – bei PayPal einfügen.', 'success', 2500); } }, icon('copy'), 'Tag kopieren')))),
        h('div', { class: 'p-step' }, h('span', { class: 'p-num' }, '2'), h('div', { class: 'grow' },
          h('div', { class: 'sr-title' }, 'Bescheid geben'),
          req
            ? h('div', null,
              h('div', { class: 'add-msg ok', style: { marginTop: '4px' } }, `✔ Anfrage gesendet ${relTime(req.at)} – der Besitzer schaltet dich bald frei.`),
              h('button', { class: 'btn ghost sm', style: { marginTop: '8px' }, onClick: async () => { try { await api('premium.cancel'); toast('Anfrage zurückgezogen.'); } catch (e) { toast(e.message, 'error'); } } }, 'Anfrage zurückziehen'))
            : h('div', null,
              h('div', { class: 'sr-desc' }, 'Tippe nach dem Bezahlen hier – der Besitzer bekommt eine Anfrage.'),
              h('button', {
                class: 'btn success sm',
                style: { marginTop: '10px' },
                onClick: async (e) => {
                  e.currentTarget.disabled = true;
                  try { await api('premium.request', ''); toast('Danke! Der Besitzer wurde benachrichtigt. 💜', 'success', 5000); } catch (err) { toast(err.message, 'error'); e.currentTarget.disabled = false; }
                },
              }, icon('check'), 'Ich habe bezahlt')))),
        h('div', { class: 'p-step' }, h('span', { class: 'p-num' }, '3'), h('div', { class: 'grow' },
          h('div', { class: 'sr-title' }, 'Premium wird freigeschaltet'),
          h('div', { class: 'sr-desc' }, 'Der Besitzer prüft die Zahlung und schaltet Premium frei – dann erscheint dein 💎 automatisch.'))),
        h('div', { class: 'muted', style: { fontSize: '12px', marginTop: '6px' } }, 'Die Zahlung läuft direkt über PayPal an den Besitzer. Nexis selbst sieht und speichert keine Zahlungsdaten.'));
    }

    body.replaceChildren(
      h('div', { class: `premium-hero ${mine || owner ? 'active' : ''}` },
        h('div', { class: 'ph-gem' }, '💎'),
        h('div', null, h('div', { class: 'ph-title' }, mine || owner ? 'Du hast Nexis Premium' : 'Nexis Premium'), h('div', { class: 'ph-sub' }, sub))),
      h('h3', null, 'Das bekommst du'),
      h('div', { class: 'perk-grid' }, perks.map(([em, title, desc]) => h('div', { class: 'perk' }, h('span', { class: 'perk-emoji' }, em), h('div', null, h('div', { class: 'perk-title' }, title), h('div', { class: 'perk-desc' }, desc))))),
      action ? [h('h3', null, 'So bekommst du Premium'), action] : null,
      owner ? h('div', { class: 'settings-card muted', style: { fontSize: '13.5px' } }, 'Preis, PayPal.me-Link und Anfragen verwaltest du im Admin-Bereich unter „Besitzer-Werkzeuge“ → „💎 Premium“.') : null);
  };
  render();
  return on('admin', render);
}

// ---------------------------------------------------------------- Darstellung
function renderAppearance(root, ctx = {}) {
  const body = h('div');
  root.append(body);
  const option = (label, active, onClick, extra) => h('button', { class: `opt-chip ${active ? 'sel' : ''}`, onClick }, extra || null, label);

  const render = () => {
    const p = state.prefs;
    const sample = h('div', { class: 'appearance-preview chat-scroll' },
      h('div', { class: 'msg-row first' },
        h('div', { class: 'msg-gutter' }, avatar(state.me.id)),
        h('div', { class: 'msg-main' },
          h('div', { class: 'msg-head' }, h('span', { class: 'msg-author', style: { '--name-c': `color-mix(in srgb, ${state.me.accent} 55%, var(--text))` } }, displayName(state.me)), h('span', { class: 'msg-time' }, 'Heute um 13:37')),
          h('div', { class: 'msg-content' }, 'So sieht dein Nexis aus ✨'))),
      h('div', { class: 'msg-row' },
        h('div', { class: 'msg-gutter' }, h('span', { class: 'msg-hover-time' }, '13:37')),
        h('div', { class: 'msg-main' }, h('div', { class: 'msg-content', html: 'Mit <strong>fett</strong>, <em>kursiv</em> und <code>Code</code>.' }))));

    body.replaceChildren(
      sample,
      h('h3', null, 'Theme'),
      h('div', { class: 'theme-grid' }, THEMES.map((t) => h('button', {
        class: `theme-card ${p.theme === t.id ? 'sel' : ''} ${t.effects ? 'special' : ''} ${t.premium && !isPremiumMe() ? 'locked' : ''}`,
        'data-theme-id': t.id,
        title: t.premium && !isPremiumMe() ? 'Nur mit 💎 Premium' : null,
        onClick: () => {
          if (t.premium && !isPremiumMe()) { toast('Dieses Theme gibt es mit 💎 Premium.'); ctx.show?.('premium'); return; }
          if (t.accent) setPref('uiAccent', t.accent);
          else if (THEMES.find((x) => x.id === p.theme)?.accent === p.uiAccent) setPref('uiAccent', '#7c5cff');
          setPref('theme', t.id);
          render();
        },
      },
      h('div', { class: 'theme-swatch', style: { background: `linear-gradient(135deg, ${t.colors[0]} 0 50%, ${t.colors[1]} 50% 100%)` } },
        h('span', { style: { background: t.colors[2] } }),
        t.accent2 ? h('span', { class: 'second', style: { background: t.accent2 } }) : null),
      h('span', null, t.name, t.jp ? h('span', { class: 'theme-jp' }, t.jp) : null, t.premium ? h('span', { class: 'premium-tag' }, '💎') : null)))),
      h('h3', null, 'App-Farbe'),
      h('div', { class: 'swatches' },
        UI_ACCENTS.map((c) => h('button', { class: `swatch ${p.uiAccent === c ? 'sel' : ''}`, style: { background: c }, title: c, onClick: () => { setPref('uiAccent', c); render(); } })),
        h('label', { class: `swatch custom ${UI_ACCENTS.includes(p.uiAccent) ? '' : 'sel'}`, title: 'Eigene Farbe' },
          h('input', { type: 'color', value: p.uiAccent, onInput: (e) => setPref('uiAccent', e.target.value), onChange: render }))),
      h('h3', null, 'Chat'),
      h('div', { class: 'settings-card' },
        h('div', { class: 'setting-row' },
          h('div', { class: 'sr-text' }, h('div', { class: 'sr-title' }, `Schriftgröße: ${p.fontSize}px`), h('div', { class: 'sr-desc' }, 'Größe der Chatnachrichten.')),
          h('input', { type: 'range', min: '12', max: '20', step: '1', value: String(p.fontSize), class: 'range', onInput: (e) => { setPref('fontSize', Number(e.target.value)); body.querySelector('.sr-title').textContent = `Schriftgröße: ${e.target.value}px`; } })),
        h('div', { class: 'setting-row' },
          h('div', { class: 'sr-text' }, h('div', { class: 'sr-title' }, 'Nachrichtenansicht')),
          h('div', { class: 'row' },
            option('Gemütlich', p.density === 'cozy', () => { setPref('density', 'cozy'); render(); }),
            option('Kompakt', p.density === 'compact', () => { setPref('density', 'compact'); render(); }))),
        h('div', { class: 'setting-row' },
          h('div', { class: 'sr-text' }, h('div', { class: 'sr-title' }, 'Chat-Hintergrund')),
          h('div', { class: 'row wrap' },
            [['none', 'Keiner'], ['dots', 'Punkte'], ['grid', 'Raster'], ['aurora', 'Aurora'], ['waves', 'Wellen']].map(([id, name]) => option(name, p.chatBg === id, () => { setPref('chatBg', id); render(); })))),
        h('div', { class: 'setting-row' },
          h('div', { class: 'sr-text' }, h('div', { class: 'sr-title' }, 'Avatar-Form')),
          h('div', { class: 'row' },
            option('Rund', p.avatarShape === 'circle', () => { setPref('avatarShape', 'circle'); render(); }),
            option('Abgerundet', p.avatarShape === 'rounded', () => { setPref('avatarShape', 'rounded'); render(); })))),
      h('h3', null, 'Töne & Bewegung'),
      h('div', { class: 'settings-card' },
        h('div', { class: 'setting-row' },
          h('div', { class: 'sr-text' }, h('div', { class: 'sr-title' }, 'Nachrichtenton')),
          h('div', { class: 'row wrap' }, SOUND_STYLES.map((s) => option(s.name, p.soundStyle === s.id, () => { setPref('soundStyle', s.id); playMessageSound(s.id); render(); })))),
        h('div', { class: 'setting-row' },
          h('div', { class: 'sr-text' }, h('div', { class: 'sr-title' }, `Lautstärke: ${p.volume}%`)),
          h('input', { type: 'range', min: '0', max: '100', step: '5', value: String(p.volume), class: 'range', onChange: (e) => { setPref('volume', Number(e.target.value)); playMessageSound(); render(); } })),
        h('div', { class: 'setting-row' },
          h('div', { class: 'sr-text' }, h('div', { class: 'sr-title' }, 'Theme-Effekte'), h('div', { class: 'sr-desc' }, 'Funken, Nebel und Klingen-Hiebe (Violet Eclipse), drehende Uhr und Blütenblätter (Crimson Clock).')),
          toggle(p.themeEffects !== false, (v) => setPref('themeEffects', v))),
        h('div', { class: 'setting-row' },
          h('div', { class: 'sr-text' }, h('div', { class: 'sr-title' }, 'Animationen reduzieren'), h('div', { class: 'sr-desc' }, 'Weniger Bewegung, z. B. bei Avatar-Effekten, Theme-Effekten und Übergängen.')),
          toggle(!!p.reduceMotion, (v) => setPref('reduceMotion', v)))),
      h('h3', null, 'Test-Buddy'),
      h('div', { class: 'settings-card' },
        h('div', { class: 'setting-row' },
          h('div', { class: 'sr-text' }, h('div', { class: 'sr-title' }, 'Chat mit Nexi leeren'), h('div', { class: 'sr-desc' }, 'Löscht den lokalen Verlauf mit deinem Test-Buddy auf diesem Gerät.')),
          h('button', { class: 'btn sm', onClick: async () => { if (await confirmModal({ title: 'Nexi-Chat leeren?', text: 'Der Verlauf wird nur auf diesem Gerät gelöscht.', confirmLabel: 'Leeren', danger: true })) { botClear(); toast('Nexi-Chat geleert – starte Nexis neu, um es zu sehen.', 'success'); } } }, 'Leeren'))),
    );
  };
  render();
  return () => {};
}

// ---------------------------------------------------------------- Sprache & Video
function renderVoice(root) {
  let micStream = null;
  let camStream = null;
  let raf = null;
  let ctx = null;
  const stopMic = () => { cancelAnimationFrame(raf); micStream?.getTracks().forEach((t) => t.stop()); micStream = null; ctx?.close().catch(() => {}); ctx = null; };
  const stopCam = () => { camStream?.getTracks().forEach((t) => t.stop()); camStream = null; };

  const inSel = h('select', { class: 'select' });
  const outSel = h('select', { class: 'select' });
  const camSel = h('select', { class: 'select' });
  const meterFill = h('div', { class: 'meter-fill' });
  const micBtn = h('button', { class: 'btn primary sm' }, 'Mikrofon testen');
  const camSlot = h('div', { class: 'cam-placeholder' }, icon('video'), h('button', { class: 'btn primary sm', onClick: () => testCam() }, 'Kamera testen'));

  const fill = async () => {
    try {
      const tmp = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => null);
      tmp?.getTracks().forEach((t) => t.stop());
    } catch { /* ohne Labels */ }
    const devices = await navigator.mediaDevices.enumerateDevices();
    const opts = (kind, sel, pref) => {
      const list = devices.filter((d) => d.kind === kind);
      sel.replaceChildren(h('option', { value: '' }, 'Standard'), ...list.filter((d) => d.deviceId !== 'default' && d.deviceId !== 'communications').map((d, i) => h('option', { value: d.deviceId, selected: d.deviceId === state.prefs[pref] }, d.label || `Gerät ${i + 1}`)));
    };
    opts('audioinput', inSel, 'audioIn');
    opts('audiooutput', outSel, 'audioOut');
    opts('videoinput', camSel, 'videoIn');
  };
  inSel.addEventListener('change', () => { setPref('audioIn', inSel.value); if (micStream) { stopMic(); testMic(); } });
  outSel.addEventListener('change', () => { setPref('audioOut', outSel.value); applyOutputDevice(); });
  camSel.addEventListener('change', () => { setPref('videoIn', camSel.value); if (camStream) { stopCam(); testCam(); } });

  const testMic = async () => {
    if (micStream) { stopMic(); micBtn.textContent = 'Mikrofon testen'; meterFill.style.width = '0'; return; }
    try {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: state.prefs.audioIn ? { ideal: state.prefs.audioIn } : undefined, noiseSuppression: state.prefs.noiseSuppression !== false } });
      ctx = new AudioContext();
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      ctx.createMediaStreamSource(micStream).connect(an);
      const data = new Uint8Array(an.fftSize);
      const loop = () => {
        an.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) { const v = (data[i] - 128) / 128; sum += v * v; }
        meterFill.style.width = `${Math.min(100, Math.sqrt(sum / data.length) * 400)}%`;
        raf = requestAnimationFrame(loop);
      };
      loop();
      micBtn.textContent = 'Test beenden';
    } catch { toast('Kein Zugriff auf das Mikrofon.', 'error'); }
  };
  micBtn.addEventListener('click', testMic);

  const testCam = async () => {
    try {
      camStream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: state.prefs.videoIn ? { ideal: state.prefs.videoIn } : undefined, width: { ideal: 1280 }, height: { ideal: 720 } } });
      const v = h('video', { class: 'cam-preview', autoplay: true, muted: true, srcObject: camStream });
      v.playsInline = true;
      const wrap = h('div', null, v, h('div', { style: { marginTop: '10px' } }, h('button', { class: 'btn sm', onClick: () => { stopCam(); wrap.replaceWith(camSlot); } }, 'Vorschau beenden')));
      camSlot.replaceWith(wrap);
    } catch { toast('Keine Kamera gefunden oder Zugriff verweigert.', 'error'); }
  };

  root.append(
    h('div', { class: 'settings-card' },
      h('div', { class: 'row', style: { gap: '16px', alignItems: 'flex-start' } },
        h('div', { class: 'grow' }, field('Eingabegerät (Mikrofon)', inSel)),
        h('div', { class: 'grow' }, field('Ausgabegerät (Lautsprecher)', outSel))),
      field('Mikrofontest', h('div', { class: 'row' }, micBtn, h('div', { class: 'meter grow' }, meterFill)), 'Sprich etwas – der Balken sollte sich bewegen.'),
      h('div', { class: 'setting-row' },
        h('div', { class: 'sr-text' }, h('div', { class: 'sr-title' }, 'Rauschunterdrückung'), h('div', { class: 'sr-desc' }, 'Filtert Tastatur- und Hintergrundgeräusche.')),
        toggle(state.prefs.noiseSuppression !== false, (v) => setPref('noiseSuppression', v)))),
    h('h3', null, 'Video'),
    h('div', { class: 'settings-card' }, field('Kamera', camSel), camSlot));
  fill();
  return () => { stopMic(); stopCam(); };
}

// ---------------------------------------------------------------- Benachrichtigungen
function renderNotifications(root) {
  root.append(h('div', { class: 'settings-card' },
    h('div', { class: 'setting-row' },
      h('div', { class: 'sr-text' }, h('div', { class: 'sr-title' }, 'Desktop-Benachrichtigungen'), h('div', { class: 'sr-desc' }, 'Zeigt neue Nachrichten und Anrufe an, wenn Nexis im Hintergrund ist.')),
      toggle(state.prefs.notifications, (v) => setPref('notifications', v))),
    h('div', { class: 'setting-row' },
      h('div', { class: 'sr-text' }, h('div', { class: 'sr-title' }, 'Töne'), h('div', { class: 'sr-desc' }, 'Nachrichten-, Beitritts- und Stummschalt-Töne. Klingeltöne bleiben immer an.')),
      toggle(state.prefs.sounds, (v) => setPref('sounds', v))),
    h('div', { class: 'setting-row' },
      h('div', { class: 'sr-text' }, h('div', { class: 'sr-title' }, 'Test'), h('div', { class: 'sr-desc' }, 'Schickt dir eine Test-Benachrichtigung.')),
      h('button', { class: 'btn sm', onClick: () => api('win.notify', { title: 'Nexis', body: 'So sehen Benachrichtigungen aus. 👋' }) }, icon('bell'), 'Testen'))));
}

// ---------------------------------------------------------------- Verbindung
function renderConnection(root, { close }) {
  const body = h('div');
  root.append(body);
  const render = () => {
    const rate = state.rate;
    body.replaceChildren(
      h('div', { class: 'settings-card' },
        h('div', { class: 'info-grid' },
          h('div', { class: 'k' }, 'Datenbank'), h('div', { class: 'v' }, state.info?.label || '–'),
          h('div', { class: 'k' }, 'Status'), h('div', { class: 'v' }, { online: 'Verbunden ✅', offline: `Offline – ${state.sync.message || ''}`, ratelimited: 'GitHub-Limit erreicht – wartet', connecting: 'Verbinde…' }[state.sync.status] || state.sync.status),
          h('div', { class: 'k' }, 'GitHub-API-Kontingent'), h('div', { class: 'v' }, rate ? `${rate.remaining} / ${rate.limit} Anfragen übrig (wieder voll in ${Math.max(0, Math.round((rate.reset - Date.now()) / 60000))} Min.)` : '–'),
          h('div', { class: 'k' }, 'Version'), h('div', { class: 'v' }, state.info?.version || '–'))),
      h('div', { class: 'settings-card' },
        h('div', { class: 'setting-row' },
          h('div', { class: 'sr-text' }, h('div', { class: 'sr-title' }, `Updates · du hast Version ${state.info?.version || '–'}`), h('div', { class: 'sr-desc' }, updateStatusText(getUpdateState()))),
          getUpdateState().status === 'available'
            ? h('button', { class: 'btn primary sm', onClick: () => openUpdateModal() }, icon('download'), 'Jetzt aktualisieren')
            : h('button', {
              class: 'btn sm',
              disabled: ['dev', 'unsupported', 'web', 'checking', 'downloading'].includes(getUpdateState().status),
              onClick: async () => { try { const s = await api('update.check'); if (s.status === 'available') openUpdateModal(); } catch (e) { toast(e.message, 'error'); } },
            }, icon('refresh'), 'Nach Updates suchen'))),
      h('div', { class: 'settings-card' },
        h('div', { class: 'setting-row' },
          h('div', { class: 'sr-text' }, h('div', { class: 'sr-title' }, 'Verbindung neu einrichten'), h('div', { class: 'sr-desc' }, 'Entfernt den gespeicherten Token von diesem PC und meldet dich ab. Deine Daten im Repo bleiben erhalten.')),
          h('button', {
            class: 'btn danger sm',
            onClick: async () => {
              const ok = await confirmModal({ title: 'Verbindung trennen?', text: 'Du musst danach Repo und Token neu eingeben.', confirmLabel: 'Trennen', danger: true });
              if (!ok) return;
              close();
              emit('reset-connection');
            },
          }, 'Trennen'))));
  };
  render();
  const offs = [on('rate', render), on('sync', render), on('update', render)];
  return () => offs.forEach((off) => off());
}
