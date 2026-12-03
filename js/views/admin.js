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

  const userMenu = (anchor, u) => {
    const owner = myRole() === 'owner';
    const canManage = u.id !== state.me.id && u.role !== 'owner' && (u.role !== 'admin' || owner);
    menu(anchor, [
      { label: 'Tag kopieren', icon: 'copy', onClick: async () => { if (await copyText(`${u.username}#${u.tag}`)) toast('Kopiert!', 'success', 1500); } },
      { label: 'ID kopieren', icon: 'hash', onClick: async () => { if (await copyText(u.id)) toast('Kopiert!', 'success', 1500); } },
      canManage ? 'sep' : null,
      canManage ? { label: 'Passwort zurücksetzen', icon: 'key', onClick: () => resetPassword(u) } : null,
      canManage && !u.banned ? { label: 'Sperren', icon: 'lock', danger: true, onClick: () => ban(u) } : null,
      canManage && u.banned ? { label: 'Sperre aufheben', icon: 'check', onClick: () => act(() => api('admin.unban', u.id), `${u.username} ist entsperrt.`) } : null,
      owner && u.id !== state.me.id && u.role === 'user' ? { label: 'Zum Admin machen', icon: 'shield', onClick: () => act(() => api('admin.setAdmin', u.id, true), `${u.username} ist jetzt Admin.`) } : null,
      owner && u.role === 'admin' ? { label: 'Admin-Rechte entziehen', icon: 'shield', onClick: () => act(() => api('admin.setAdmin', u.id, false), 'Admin-Rechte entzogen.') } : null,
      canManage ? 'sep' : null,
      canManage ? { label: 'Account löschen', icon: 'trash', danger: true, onClick: () => removeUser(u) } : null,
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
          h('div', { class: 'au-name' }, displayName(u), h('span', { class: 'tag-num' }, ` ${u.username}#${u.tag}`), u.role !== 'user' ? h('span', { class: `role-badge ${u.role}` }, ROLE_LABEL[u.role]) : null, u.banned ? h('span', { class: 'role-badge banned' }, '⛔ Gesperrt') : null),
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
      h('h3', null, '📣 Ankündigung an alle'),
      renderAnnouncement(),
      h('h3', null, `👥 Nutzer (${users.length})`),
      h('div', { class: 'row wrap', style: { marginBottom: '10px' } }, filterChip('all', 'Alle'), filterChip('online', 'Online'), filterChip('admins', 'Admins'), filterChip('banned', 'Gesperrt')),
      search,
      list,
      renderRelay(),
      renderInvite());
    renderList();
  };

  load();
  const off = on('admin', load);
  return () => { alive = false; off(); };
}
