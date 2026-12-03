// Admin-Bereich: Übersicht, Nutzerverwaltung, Ankündigungen, Handy-Einladung.
import { api } from '../api.js';
import {
  h, icon, iconBtn, relTime, fmtDate, copyText, spinner,
} from '../dom.js';
import {
  state, on, avatar, displayName, roleOf,
} from '../state.js';
import { openModal, toast, confirmModal, menu } from '../ui.js';

const ROLE_LABEL = { owner: '👑 Besitzer', admin: '🛡️ Admin', user: 'Mitglied' };

export function renderAdmin(root) {
  const body = h('div', { class: 'admin' }, h('div', { class: 'row', style: { padding: '30px 0' } }, spinner(), 'Lade Admin-Daten…'));
  root.append(body);
  let data = null;
  let query = '';
  let filter = 'all';
  let alive = true;

  const load = async () => {
    try {
      data = await api('admin.overview');
      data.ice = await api('admin.ice').catch(() => []);
      if (roleOf(state.me.id) === 'owner') {
        data.owner = await api('owner.settings').catch(() => null);
        data.audit = await api('owner.audit').catch(() => []);
        data.prem = await api('owner.premium').catch(() => null);
      }
      for (const u of data.users) if (!state.users.has(u.id)) state.users.set(u.id, u);
      if (alive) render();
    } catch (e) {
      body.replaceChildren(h('div', { class: 'settings-card' }, `Fehler: ${e.message}`));
    }
  };

  const act = async (fn, okMsg) => {
    try { await fn(); if (okMsg) toast(okMsg, 'success'); await load(); } catch (e) { toast(e.message, 'error'); }
  };

  const myRole = () => roleOf(state.me.id);

  const perm = (k) => myRole() === 'owner' || state.admin.settings?.adminPerms?.[k] !== false;

  const userMenu = (anchor, u) => {
    const owner = myRole() === 'owner';
    const canManage = u.id !== state.me.id && u.role !== 'owner' && (u.role !== 'admin' || owner);
    menu(anchor, [
      { label: 'Tag kopieren', icon: 'copy', onClick: async () => { if (await copyText(`${u.username}#${u.tag}`)) toast('Kopiert!', 'success', 1500); } },
      { label: 'ID kopieren', icon: 'hash', onClick: async () => { if (await copyText(u.id)) toast('Kopiert!', 'success', 1500); } },
      canManage ? 'sep' : null,
      canManage && perm('password') ? { label: 'Passwort zurücksetzen', icon: 'key', onClick: () => resetPassword(u) } : null,
      canManage && perm('ban') && !u.banned ? { label: 'Sperren', icon: 'lock', danger: true, onClick: () => ban(u) } : null,
      canManage && perm('ban') && u.banned ? { label: 'Sperre aufheben', icon: 'check', onClick: () => act(() => api('admin.unban', u.id), `${u.username} ist entsperrt.`) } : null,
      owner && u.id !== state.me.id && u.role === 'user' ? { label: 'Zum Admin machen', icon: 'shield', onClick: () => act(() => api('admin.setAdmin', u.id, true), `${u.username} ist jetzt Admin.`) } : null,
      owner && u.role === 'admin' ? { label: 'Admin-Rechte entziehen', icon: 'shield', onClick: () => act(() => api('admin.setAdmin', u.id, false), 'Admin-Rechte entzogen.') } : null,
      canManage ? 'sep' : null,
      canManage && perm('delete') ? { label: 'Account löschen', icon: 'trash', danger: true, onClick: () => removeUser(u) } : null,
      owner ? 'sep' : null,
      owner ? { label: 'Abzeichen vergeben', icon: 'sparkles', desc: 'Nur Besitzer', onClick: () => editBadges(u) } : null,
      owner && u.role !== 'owner' && !u.premium ? { label: '💎 Premium geben', icon: 'sparkles', desc: 'Nur Besitzer', onClick: () => act(() => api('owner.setPremium', u.id, true, 'vom Besitzer'), `${u.username} hat jetzt Premium.`) } : null,
      owner && u.premium ? { label: 'Premium entziehen', icon: 'x', desc: 'Nur Besitzer', onClick: () => act(() => api('owner.setPremium', u.id, false), 'Premium entzogen.') } : null,
      owner && u.id !== state.me.id && !u.banned ? { label: 'Besitz übertragen', icon: 'shield', danger: true, desc: 'Nur Besitzer', onClick: () => transferOwner(u) } : null,
    ].filter(Boolean), { placement: 'bottom' });
  };

  const ban = (u) => {
    const reason = h('input', { class: 'input', maxlength: '200', placeholder: 'z. B. Spam' });
    openModal({
      title: `${u.username}#${u.tag} sperren`,
      text: 'Gesperrte Nutzer werden sofort abgemeldet und können sich nicht mehr anmelden.',
      body: h('div', { class: 'field' }, h('label', { class: 'field-label' }, 'Grund (wird angezeigt)'), reason),
      actions: [
        { label: 'Abbrechen', kind: 'ghost' },
        { label: 'Sperren', kind: 'danger', submit: true, onClick: () => act(() => api('admin.ban', u.id, reason.value), `${u.username} wurde gesperrt.`) },
      ],
    });
  };

  const resetPassword = (u) => {
    const pw = h('input', { class: 'input', type: 'text', value: Math.random().toString(36).slice(2, 10), spellcheck: 'false' });
    openModal({
      title: `Passwort von ${u.username}#${u.tag} zurücksetzen`,
      text: 'Setze ein neues Passwort und gib es der Person. Sie kann es danach in den Einstellungen ändern.',
      body: h('div', { class: 'field' }, h('label', { class: 'field-label' }, 'Neues Passwort'), pw),
      actions: [
        { label: 'Abbrechen', kind: 'ghost' },
        {
          label: 'Zurücksetzen',
          kind: 'primary',
          submit: true,
          onClick: async () => {
            await api('admin.resetPassword', u.id, pw.value);
            await copyText(pw.value);
            toast('Passwort geändert und in die Zwischenablage kopiert.', 'success', 5000);
          },
        },
      ],
    });
  };

  const removeUser = async (u) => {
    const ok = await confirmModal({
      title: `${u.username}#${u.tag} löschen?`,
      text: 'Der Account wird endgültig aus dem Repo gelöscht (Profil, Freundesliste, Status, Profilbild). Chats bleiben erhalten. Das kann nicht rückgängig gemacht werden.',
      confirmLabel: 'Endgültig löschen',
      danger: true,
    });
    if (ok) act(() => api('admin.delete', u.id), 'Account gelöscht.');
  };

  const statCard = (label, value, ico, cls = '') => h('div', { class: `stat-card ${cls}` }, h('span', { class: 'stat-ico' }, icon(ico)), h('div', null, h('div', { class: 'stat-value' }, value), h('div', { class: 'stat-label' }, label)));

  const renderAnnouncement = () => {
    const cur = data.announcement;
    const text = h('textarea', { class: 'textarea', maxlength: '500', placeholder: 'z. B. „Am Samstag gibt es ein Update – bitte neu installieren!“' });
    text.value = cur?.text || '';
    let level = cur?.level || 'info';
    const levels = h('div', { class: 'row wrap' });
    const renderLevels = () => levels.replaceChildren(...[['info', 'Info', 'info'], ['success', 'Erfolg', 'check'], ['warning', 'Warnung', 'alert'], ['danger', 'Wichtig', 'bell']].map(([id, name, ico]) => h('button', { class: `opt-chip lvl-${id} ${level === id ? 'sel' : ''}`, onClick: () => { level = id; renderLevels(); } }, icon(ico), name)));
    renderLevels();
    return h('div', { class: 'settings-card' },
      h('div', { class: 'field' }, h('label', { class: 'field-label' }, 'Text (alle sehen ihn oben als Banner)'), text),
      h('div', { class: 'field' }, h('label', { class: 'field-label' }, 'Art'), levels),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary sm', onClick: () => act(() => api('admin.announce', { text: text.value, level }), 'Ankündigung veröffentlicht!') }, icon('send'), cur ? 'Aktualisieren' : 'Veröffentlichen'),
        cur ? h('button', { class: 'btn ghost sm', onClick: () => act(() => api('admin.announce', { text: '' }), 'Ankündigung entfernt.') }, 'Entfernen') : null,
        cur ? h('span', { class: 'muted', style: { fontSize: '12.5px' } }, `Aktiv seit ${relTime(cur.at)}`) : null));
  };

  // ---------------------------------------------------------- Anruf-Relay (TURN)
  const testRelay = async (servers) => {
    const pc = new RTCPeerConnection({ iceServers: servers, iceTransportPolicy: 'relay' });
    pc.createDataChannel('test');
    let relay = false;
    pc.onicecandidate = (e) => { if (e.candidate && / typ relay/.test(e.candidate.candidate)) relay = true; };
    await pc.setLocalDescription(await pc.createOffer());
    await new Promise((r) => {
      const t = setTimeout(r, 8000);
      pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); r(); } };
    });
    pc.close();
    return relay;
  };

  const renderRelay = () => {
    const cur = data.ice || [];
    const first = cur[0] || {};
    const urls = h('input', { class: 'input', placeholder: 'turn:relay.example.com:3478, turns:relay.example.com:443?transport=tcp', value: (first.urls || []).join(', '), spellcheck: 'false' });
    const user = h('input', { class: 'input', placeholder: 'Benutzername', value: first.username || '', spellcheck: 'false', autocomplete: 'off' });
    const pass = h('input', { class: 'input', type: 'password', placeholder: 'Passwort / Credential', value: first.credential || '', autocomplete: 'off' });
    const out = h('div', { class: 'invite-out' });
    const servers = () => [{ urls: urls.value.split(/[\s,]+/).filter(Boolean), username: user.value.trim(), credential: pass.value }];
    return h('div', null,
      h('h3', null, '📞 Anruf-Relay (TURN)'),
      h('div', { class: 'settings-card' },
        h('p', { class: 'muted', style: { margin: '0 0 12px', fontSize: '13.5px' } },
          'Wenn Anrufe zwischen zwei Geräten im selben WLAN oder Hotspot scheitern, hilft ein Relay-Server: Er leitet Ton und Bild weiter, wenn keine direkte Verbindung möglich ist (der Inhalt bleibt verschlüsselt). Kostenlose TURN-Zugänge gibt es z. B. bei Metered oder ExpressTURN – einfach die Daten von dort hier eintragen. Gilt sofort für alle Geräte.'),
        cur.length ? h('div', { class: 'add-msg ok', style: { margin: '0 0 12px' } }, '✔ Ein Relay-Server ist eingerichtet.') : null,
        h('div', { class: 'field' }, h('label', { class: 'field-label' }, 'Server-Adresse(n)'), urls),
        h('div', { class: 'row', style: { alignItems: 'flex-start' } },
          h('div', { class: 'field grow' }, h('label', { class: 'field-label' }, 'Benutzername'), user),
          h('div', { class: 'field grow' }, h('label', { class: 'field-label' }, 'Passwort'), pass)),
        h('div', { class: 'row wrap' },
          h('button', {
            class: 'btn sm',
            onClick: async (e) => {
              const btn = e.currentTarget;
              btn.disabled = true;
              out.replaceChildren(h('span', { class: 'muted' }, 'Teste Relay-Server … (bis zu 8 Sekunden)'));
              try {
                const ok = await testRelay(servers());
                out.replaceChildren(h('div', { class: `add-msg ${ok ? 'ok' : 'err'}` }, ok ? '✔ Relay funktioniert – Anrufe klappen jetzt auch über schwierige Netzwerke.' : '✗ Keine Relay-Verbindung. Adresse, Benutzername oder Passwort stimmen nicht (oder der Server ist nicht erreichbar).'));
              } catch (err) {
                out.replaceChildren(h('div', { class: 'add-msg err' }, `✗ ${err.message}`));
              } finally { btn.disabled = false; }
            },
          }, icon('wave'), 'Testen'),
          h('button', { class: 'btn primary sm', onClick: () => act(() => api('admin.setIce', servers()), 'Relay-Server gespeichert – gilt ab dem nächsten Anruf.') }, 'Speichern'),
          cur.length ? h('button', { class: 'btn ghost sm', onClick: () => act(() => api('admin.setIce', []), 'Relay-Server entfernt.') }, 'Entfernen') : null),
        out));
  };

  const renderInvite = () => {
    if (state.info?.backend === 'demo' || state.info?.backend === 'local') return null;
    const out = h('div', { class: 'invite-out' });
    return h('div', null,
      h('h3', null, '📱 Handy-Einladung'),
      h('div', { class: 'settings-card' },
        h('p', { class: 'muted', style: { margin: '0 0 12px', fontSize: '13.5px' } }, 'Ein Link, mit dem Freunde die Web-App auf dem Handy öffnen – ohne etwas einzurichten. Er enthält den Zugriffsschlüssel, also nur an Vertraute schicken.'),
        h('button', {
          class: 'btn sm',
          onClick: async () => {
            try {
              const r = await api('admin.inviteLink');
              if (!r.link) { out.replaceChildren(h('div', { class: 'muted' }, 'Die Web-App ist noch nicht veröffentlicht (in config.json fehlt "webUrl").')); return; }
              await copyText(r.link);
              out.replaceChildren(h('div', { class: 'add-msg ok' }, '✔ Einladungslink kopiert – einfach per Nachricht an Freunde schicken.'));
            } catch (e) { toast(e.message, 'error'); }
          },
        }, icon('link'), 'Einladungslink kopieren'),
        out));
  };

  // ---------------------------------------------------------- Nur Besitzer
  const BADGE_COLORS = ['#7c5cff', '#22d3ee', '#22c55e', '#eab308', '#f97316', '#ef4444', '#ec4899', '#a855f7', '#d4af37', '#94a3b8'];

  const editBadges = (u) => {
    let list = (state.admin.badges?.[u.id] || []).map((b) => ({ ...b }));
    const rows = h('div', { class: 'badge-rows' });
    const preview = h('div', { class: 'badge-preview' });
    const renderRows = () => {
      preview.replaceChildren(h('span', { class: 'muted' }, 'Vorschau: '), h('b', null, displayName(u)), ...list.filter((b) => b.text || b.emoji).map((b) => h('span', { class: 'role-badge custom', style: { '--badge-c': b.color } }, `${b.emoji ? `${b.emoji} ` : ''}${b.text}`.trim())));
      rows.replaceChildren(...list.map((b, i) => h('div', { class: 'badge-row' },
        h('input', { class: 'input emoji-input', value: b.emoji, maxlength: '8', placeholder: '⭐', onInput: (e) => { b.emoji = e.target.value; renderPreviewOnly(); } }),
        h('input', { class: 'input', value: b.text, maxlength: '20', placeholder: 'z. B. VIP', onInput: (e) => { b.text = e.target.value; renderPreviewOnly(); } }),
        h('div', { class: 'swatches mini' }, BADGE_COLORS.map((c) => h('button', { type: 'button', class: `swatch ${b.color === c ? 'sel' : ''}`, style: { background: c }, onClick: () => { b.color = c; renderRows(); } }))),
        iconBtn('trash', { title: 'Entfernen', onClick: () => { list.splice(i, 1); renderRows(); } }))),
      list.length < 3 ? h('button', { type: 'button', class: 'btn sm', onClick: () => { list.push({ emoji: '⭐', text: '', color: BADGE_COLORS[list.length] }); renderRows(); } }, icon('plus'), 'Abzeichen hinzufügen') : null);
    };
    const renderPreviewOnly = () => {
      preview.replaceChildren(h('span', { class: 'muted' }, 'Vorschau: '), h('b', null, displayName(u)), ...list.filter((b) => b.text || b.emoji).map((b) => h('span', { class: 'role-badge custom', style: { '--badge-c': b.color } }, `${b.emoji ? `${b.emoji} ` : ''}${b.text}`.trim())));
    };
    renderRows();
    openModal({
      title: `Abzeichen für ${u.username}#${u.tag}`,
      text: 'Bis zu 3 eigene Abzeichen – sie erscheinen bei allen neben dem Namen.',
      body: h('div', null, rows, preview),
      actions: [
        { label: 'Abbrechen', kind: 'ghost' },
        { label: 'Speichern', kind: 'primary', submit: true, onClick: () => act(() => api('owner.badges', u.id, list), 'Abzeichen gespeichert.') },
      ],
    });
  };

  const transferOwner = async (u) => {
    const ok = await confirmModal({
      title: `Besitz an ${u.username}#${u.tag} übertragen?`,
      text: `${u.username} wird Besitzer mit allen Rechten. Du wirst Admin und kannst das nicht selbst rückgängig machen – nur der neue Besitzer kann den Besitz zurückgeben.`,
      confirmLabel: 'Besitz übertragen',
      danger: true,
    });
    if (ok) act(() => api('owner.transfer', u.id), `${u.username} ist jetzt Besitzer.`);
  };

  const AUDIT_TEXT = {
    ban: 'hat {t} gesperrt', unban: 'hat {t} entsperrt', password: 'hat das Passwort von {t} zurückgesetzt',
    delete: 'hat den Account {d} gelöscht', 'admin-add': 'hat {t} zum Admin gemacht', 'admin-remove': 'hat {t} die Admin-Rechte entzogen',
    announce: 'hat eine Ankündigung veröffentlicht', 'announce-remove': 'hat die Ankündigung entfernt',
    relay: 'hat das Anruf-Relay eingestellt', 'relay-remove': 'hat das Anruf-Relay entfernt',
    'maintenance-on': 'hat den Wartungsmodus eingeschaltet', 'maintenance-off': 'hat den Wartungsmodus ausgeschaltet',
    registration: 'hat die Registrierung auf „{d}“ gestellt', 'min-version': 'hat die Mindestversion auf {d} gesetzt',
    perms: 'hat die Admin-Rechte geändert (gesperrt: {d})', 'logout-all': 'hat alle abgemeldet',
    transfer: 'hat den Besitz an {t} übertragen', badges: 'hat {t} Abzeichen gegeben: {d}',
    'premium-on': 'hat {t} Premium gegeben', 'premium-off': 'hat {t} Premium entzogen', 'premium-decline': 'hat die Premium-Anfrage von {t} abgelehnt', 'premium-config': 'hat Premium eingestellt ({d})',
  };
  const userName = (id) => { const u = state.users.get(id) || data.users.find((x) => x.id === id); return u ? `${u.username}#${u.tag}` : 'einen gelöschten Nutzer'; };

  const renderPremiumAdmin = () => {
    const pm = data.prem;
    if (!pm) return null;
    const cfg = pm.config || {};
    const enabled = h('input', { type: 'checkbox', checked: cfg.enabled });
    const price = h('input', { class: 'input', value: String(cfg.price || '2').replace('.', ','), style: { maxWidth: '90px' }, placeholder: '2' });
    const paypal = h('input', { class: 'input', value: cfg.paypal || '', placeholder: 'paypal.me/deinname', spellcheck: 'false' });
    const save = () => act(() => api('owner.premiumConfig', { enabled: enabled.checked, price: price.value, paypal: paypal.value }), 'Premium-Einstellungen gespeichert.');
    enabled.addEventListener('change', save);
    const reqs = Object.entries(pm.requests || {}).sort((a, b) => b[1].at - a[1].at);
    const members = Object.entries(pm.premium || {}).sort((a, b) => b[1].since - a[1].since);
    return h('div', { class: 'settings-card premium-admin' },
      h('div', { class: 'setting-row' },
        h('div', { class: 'sr-text' }, h('div', { class: 'sr-title' }, '💎 Premium'), h('div', { class: 'sr-desc' }, 'Freunde zahlen per PayPal.me an dich und tippen „Ich habe bezahlt“. Du prüfst die Zahlung bei PayPal und schaltest hier frei.')),
        h('label', { class: 'switch' }, enabled, h('span', { class: 'track' }), h('span', { class: 'knob' }))),
      h('div', { class: 'row wrap', style: { padding: '4px 0 10px', alignItems: 'flex-end' } },
        h('div', { class: 'field', style: { margin: 0 } }, h('label', { class: 'field-label' }, 'Preis (€)'), price),
        h('div', { class: 'field grow', style: { margin: 0 } }, h('label', { class: 'field-label' }, 'Dein PayPal.me-Link'), paypal),
        h('button', { class: 'btn primary sm', onClick: save }, 'Speichern')),
      h('div', { class: 'sr-title', style: { margin: '10px 0 6px' } }, `Offene Anfragen (${reqs.length})`),
      reqs.length ? h('div', { class: 'premium-list' }, reqs.map(([id, r]) => h('div', { class: 'premium-row' },
        avatar(id, { size: 30 }),
        h('div', { class: 'grow' }, h('b', null, userName(id)), h('div', { class: 'muted', style: { fontSize: '12px' } }, `sagt „bezahlt“ · ${relTime(r.at)}${r.note ? ` · ${r.note}` : ''}`)),
        h('button', { class: 'btn success sm', onClick: () => act(() => api('owner.setPremium', id, true, 'Zahlung bestätigt'), `${userName(id)} hat jetzt Premium. 💎`) }, icon('check'), 'Freischalten'),
        h('button', { class: 'btn ghost sm', onClick: () => act(() => api('owner.declinePremium', id), 'Anfrage abgelehnt.') }, 'Ablehnen'))))
        : h('div', { class: 'muted', style: { fontSize: '13px' } }, 'Keine offenen Anfragen.'),
      h('div', { class: 'sr-title', style: { margin: '14px 0 6px' } }, `Premium-Mitglieder (${members.length})`),
      members.length ? h('div', { class: 'premium-list' }, members.map(([id, m]) => h('div', { class: 'premium-row' },
        avatar(id, { size: 30 }),
        h('div', { class: 'grow' }, h('b', null, userName(id)), h('div', { class: 'muted', style: { fontSize: '12px' } }, `seit ${fmtDate(m.since)}`)),
        h('button', { class: 'btn ghost sm', onClick: () => act(() => api('owner.setPremium', id, false), 'Premium entzogen.') }, 'Entziehen'))))
        : h('div', { class: 'muted', style: { fontSize: '13px' } }, 'Noch niemand – du kannst Premium auch über das Menü bei jedem Nutzer verschenken.'));
  };

  const renderOwnerTools = () => {
    const s = data.owner;
    if (!s) return null;
    const PERM_LABEL = { ban: 'Nutzer sperren & entsperren', delete: 'Accounts löschen', password: 'Passwörter zurücksetzen', announce: 'Ankündigungen veröffentlichen', relay: 'Anruf-Relay einstellen', invite: 'Handy-Einladungslinks erstellen' };
    const maintMsg = h('input', { class: 'input', value: s.maintenance.message, maxlength: '300', placeholder: 'z. B. Kurzes Update – in 10 Minuten sind wir zurück!' });
    const minIn = h('input', { class: 'input', value: s.minVersion, placeholder: state.info?.version || '1.1.0', style: { maxWidth: '160px' } });
    const regChip = (mode, label) => h('button', { class: `opt-chip ${s.registration.mode === mode ? 'sel' : ''}`, onClick: () => act(() => api('owner.registration', { mode }), 'Registrierung geändert.') }, label);
    const audit = (data.audit || []).slice(0, data.auditAll ? 300 : 12);
    return h('div', { class: 'owner-tools' },
      h('h3', null, '👑 Besitzer-Werkzeuge'),
      h('p', { class: 'muted', style: { margin: '-6px 0 12px', fontSize: '13.5px' } }, 'Diese Funktionen hast nur du – Admins sehen sie nicht.'),
      renderPremiumAdmin(),

      h('div', { class: 'settings-card' },
        h('div', { class: 'setting-row' },
          h('div', { class: 'sr-text' }, h('div', { class: 'sr-title' }, '🛠️ Wartungsmodus'), h('div', { class: 'sr-desc' }, 'Sperrt Nexis für alle außer dir und den Admins – mit deiner Nachricht.')),
          h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: s.maintenance.on, onChange: (e) => act(() => api('owner.maintenance', { on: e.target.checked, message: maintMsg.value }), e.target.checked ? 'Wartungsmodus an.' : 'Wartungsmodus aus.') }), h('span', { class: 'track' }), h('span', { class: 'knob' }))),
        h('div', { class: 'row', style: { paddingBottom: '6px' } }, maintMsg, h('button', { class: 'btn sm', onClick: () => act(() => api('owner.maintenance', { on: s.maintenance.on, message: maintMsg.value }), 'Nachricht gespeichert.') }, 'Speichern'))),

      h('div', { class: 'settings-card' },
        h('div', { class: 'setting-row' },
          h('div', { class: 'sr-text' }, h('div', { class: 'sr-title' }, '🚪 Registrierung'), h('div', { class: 'sr-desc' }, 'Wer darf neue Accounts erstellen?')),
          h('div', { class: 'row wrap' }, regChip('open', 'Offen'), regChip('code', 'Mit Code'), regChip('closed', 'Geschlossen'))),
        s.registration.mode === 'code' ? h('div', { class: 'invite-code-row' },
          h('span', { class: 'muted' }, 'Einladungscode:'),
          h('span', { class: 'invite-code' }, s.registration.code),
          h('button', { class: 'btn sm', onClick: async () => { if (await copyText(s.registration.code)) toast('Code kopiert!', 'success', 1500); } }, icon('copy'), 'Kopieren'),
          h('button', { class: 'btn ghost sm', onClick: () => act(() => api('owner.registration', { mode: 'code', newCode: true }), 'Neuer Code erstellt – der alte gilt nicht mehr.') }, icon('refresh'), 'Neuer Code')) : null),

      h('div', { class: 'settings-card' },
        h('div', { class: 'setting-row' },
          h('div', { class: 'sr-text' }, h('div', { class: 'sr-title' }, '⬆️ Update erzwingen'), h('div', { class: 'sr-desc' }, `Desktop-Apps unter dieser Version sind gesperrt, bis sie aktualisiert haben. Deine Version: ${state.info?.version || '–'}.`)),
          h('div', { class: 'row' }, minIn,
            h('button', { class: 'btn primary sm', onClick: () => act(() => api('owner.minVersion', minIn.value), minIn.value ? `Mindestversion ${minIn.value} gilt jetzt.` : 'Keine Mindestversion mehr.') }, 'Festlegen'),
            s.minVersion ? h('button', { class: 'btn ghost sm', onClick: () => act(() => api('owner.minVersion', ''), 'Keine Mindestversion mehr.') }, 'Aufheben') : null))),

      h('div', { class: 'settings-card' },
        h('div', { class: 'sr-title', style: { marginBottom: '4px' } }, '🛡️ Was dürfen Admins?'),
        Object.entries(PERM_LABEL).map(([k, label]) => h('div', { class: 'setting-row' },
          h('div', { class: 'sr-text' }, h('div', null, label)),
          h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: s.adminPerms[k] !== false, onChange: (e) => act(() => api('owner.perms', { [k]: e.target.checked }), 'Admin-Rechte gespeichert.') }), h('span', { class: 'track' }), h('span', { class: 'knob' }))))),

      h('div', { class: 'settings-card' },
        h('div', { class: 'setting-row' },
          h('div', { class: 'sr-text' }, h('div', { class: 'sr-title' }, '🚫 Alle abmelden'), h('div', { class: 'sr-desc' }, 'Meldet sofort alle Geräte ab (außer dich) – z. B. wenn ein Passwort oder der Zugang in falsche Hände geraten ist.')),
          h('button', {
            class: 'btn danger sm',
            onClick: async () => {
              const ok = await confirmModal({ title: 'Alle abmelden?', text: 'Alle außer dir müssen sich neu anmelden.', confirmLabel: 'Alle abmelden', danger: true });
              if (ok) act(() => api('owner.logoutAll'), 'Alle wurden abgemeldet.');
            },
          }, 'Alle abmelden'))),

      h('div', { class: 'settings-card' },
        h('div', { class: 'sr-title', style: { marginBottom: '8px' } }, '📜 Protokoll'),
        audit.length ? h('div', { class: 'audit-list' }, audit.map((a) => h('div', { class: 'audit-row' },
          h('span', { class: 'audit-time' }, relTime(a.at)),
          h('span', null, h('b', null, userName(a.by)), ' ', (AUDIT_TEXT[a.action] || a.action).replace('{t}', a.target ? userName(a.target) : '').replace('{d}', a.detail || ''))))) : h('div', { class: 'muted' }, 'Noch keine Einträge.'),
        (data.audit || []).length > 12 && !data.auditAll ? h('button', { class: 'btn ghost sm', style: { marginTop: '8px' }, onClick: () => { data.auditAll = true; render(); } }, `Alle ${data.audit.length} Einträge anzeigen`) : null));
  };

  const render = () => {
    const s = data.stats;
    const q = query.toLowerCase();
    const users = data.users.filter((u) => (!q || `${u.displayName} ${u.username}#${u.tag} ${u.id}`.toLowerCase().includes(q))
      && (filter === 'all' || (filter === 'online' && u.online) || (filter === 'banned' && u.banned) || (filter === 'admins' && u.role !== 'user')));
    const search = h('input', { class: 'input', placeholder: 'Nutzer suchen (Name, Tag oder ID)', value: query });
    search.addEventListener('input', () => { query = search.value; renderList(); });
    const list = h('div', { class: 'admin-users' });
    const renderList = () => {
      const q2 = query.toLowerCase();
      const rows = data.users.filter((u) => (!q2 || `${u.displayName} ${u.username}#${u.tag} ${u.id}`.toLowerCase().includes(q2))
        && (filter === 'all' || (filter === 'online' && u.online) || (filter === 'banned' && u.banned) || (filter === 'admins' && u.role !== 'user')));
      list.replaceChildren(...(rows.length ? rows.map((u) => h('div', { class: `admin-user ${u.banned ? 'banned' : ''}` },
        avatar(u.id, { size: 36 }),
        h('div', { class: 'au-text' },
          h('div', { class: 'au-name' }, displayName(u), h('span', { class: 'tag-num' }, ` ${u.username}#${u.tag}`), u.role !== 'user' ? h('span', { class: `role-badge ${u.role}` }, ROLE_LABEL[u.role]) : null, u.banned ? h('span', { class: 'role-badge banned' }, '⛔ Gesperrt') : null, u.premium ? h('span', { class: 'role-badge premium' }, '💎') : null),
          h('div', { class: 'au-sub' },
            u.online ? h('span', { class: 'online-dot' }, '● Online') : (u.lastSeen ? `zuletzt ${relTime(u.lastSeen)}` : 'noch nie online'),
            ` · ${u.friends} Freund${u.friends === 1 ? '' : 'e'} · dabei seit ${fmtDate(u.createdAt)}`,
            u.banned?.reason ? ` · Grund: ${u.banned.reason}` : '')),
        iconBtn('more', { title: 'Aktionen', onClick: (e) => userMenu(e.currentTarget, u) }))) : [h('div', { class: 'muted', style: { padding: '16px' } }, 'Keine Nutzer gefunden.')]));
    };
    const filterChip = (id, label) => h('button', { class: `opt-chip ${filter === id ? 'sel' : ''}`, onClick: () => { filter = id; render(); } }, label);

    body.replaceChildren(
      h('div', { class: 'admin-hero' },
        h('div', null, h('div', { class: 'ah-title' }, `${ROLE_LABEL[myRole()]}-Bereich`), h('div', { class: 'muted' }, myRole() === 'owner' ? 'Du hast alle Rechte – auch Admins ernennen.' : 'Du kannst Nutzer verwalten und Ankündigungen machen.')),
        iconBtn('refresh', { title: 'Aktualisieren', onClick: () => { body.querySelector('.stat-grid')?.classList.add('loading'); load(); } })),
      h('div', { class: 'stat-grid' },
        statCard('Accounts', s.users, 'users'),
        statCard('Gerade online', s.online, 'wave', 'green'),
        statCard('Nachrichten heute', s.messagesToday, 'message'),
        statCard('Chats', s.dms, 'at'),
        statCard('Gruppen', s.groups || 0, 'users'),
        statCard('Anhänge', s.attachments, 'image'),
        statCard('Gesperrt', s.banned, 'lock', s.banned ? 'red' : ''),
        statCard('Dateien im Repo', s.files, 'github'),
        statCard('API übrig', data.rate ? `${data.rate.remaining}` : '–', 'refresh')),
      renderOwnerTools(),
      perm('announce') ? [h('h3', null, '📣 Ankündigung an alle'), renderAnnouncement()] : null,
      h('h3', null, `👥 Nutzer (${users.length})`),
      h('div', { class: 'row wrap', style: { marginBottom: '10px' } }, filterChip('all', 'Alle'), filterChip('online', 'Online'), filterChip('admins', 'Admins'), filterChip('banned', 'Gesperrt')),
      search,
      list,
      perm('relay') ? renderRelay() : null,
      perm('invite') ? renderInvite() : null);
    renderList();
  };

  load();
  const off = on('admin', load);
  return () => { alive = false; off(); };
}
