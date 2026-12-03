// Einrichtung (GitHub-Verbindung), Anmelden und Registrieren.
import { api } from '../api.js';
import { h, icon, iconBtn } from '../dom.js';

function background() {
  const nodes = Array.from({ length: 14 }, (_, i) => h('span', {
    class: 'node',
    style: { left: `${(i * 37) % 100}%`, top: `${(i * 61 + 13) % 100}%`, animationDelay: `${(i * 0.7) % 4}s` },
  }));
  return h('div', { class: 'auth-bg' },
    h('div', { class: 'blob b1' }), h('div', { class: 'blob b2' }), h('div', { class: 'blob b3' }),
    h('div', { class: 'grid' }), nodes);
}

function sidePanel() {
  return h('div', { class: 'auth-side' },
    h('img', { class: 'logo-big', src: 'assets/logo.svg', alt: 'Nexis' }),
    h('h2', null, 'Nexis'),
    h('p', null, 'Dein Ort zum Schreiben, Reden und Abhängen.'),
    h('div', { class: 'chips' },
      h('div', { class: 'chip' }, icon('hash'), 'Freunde finden mit Name#1234'),
      h('div', { class: 'chip' }, icon('message'), 'Chats mit Bildern & Dateien'),
      h('div', { class: 'chip' }, icon('video'), 'Sprach-, Video- & Bildschirm-Anrufe'),
      h('div', { class: 'chip' }, icon('github'), 'Alles gespeichert in deinem GitHub')));
}

function field(label, input, extra) {
  const lab = h('label', { class: 'field-label' }, label);
  return h('div', { class: 'field' }, lab, input, extra || null);
}

function passwordInput(props) {
  const input = h('input', { class: 'input', type: 'password', ...props });
  const toggle = iconBtn('eye', {
    title: 'Passwort anzeigen',
    onClick: () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      toggle.replaceChildren(icon(show ? 'eyeOff' : 'eye'));
    },
    tabindex: '-1',
  });
  return { wrap: h('div', { class: 'input-wrap' }, input, toggle), input };
}

function errorBox(msg) {
  return h('div', { class: 'form-error' }, icon('alert'), h('span', null, msg));
}

// ---------------------------------------------------------------- Anmelden / Registrieren
export function renderAuth(root, { onAuthed, info }) {
  let mode = 'login';
  const card = h('div', { class: 'auth-card' });
  root.replaceChildren(h('div', { class: 'auth' }, background(), card));

  const render = () => {
    const isLogin = mode === 'login';
    const errorSlot = h('div');
    const user = h('input', { class: 'input', autocomplete: 'username', spellcheck: 'false', maxlength: '29', placeholder: isLogin ? 'z. B. Nova oder Nova#0420' : 'z. B. Nova' });
    const pw = passwordInput({ autocomplete: isLogin ? 'current-password' : 'new-password', maxlength: '200' });
    const pw2 = isLogin ? null : passwordInput({ autocomplete: 'new-password', maxlength: '200' });
    const codeIn = h('input', { class: 'input', placeholder: 'z. B. K7M2QX', maxlength: '12', spellcheck: 'false', style: { textTransform: 'uppercase', letterSpacing: '.15em' } });
    const codeSlot = h('div');
    const remember = h('input', { type: 'checkbox', checked: true });
    const submit = h('button', { class: 'btn grad lg block', type: 'submit' }, isLogin ? 'Anmelden' : 'Account erstellen');
    const tagPreview = h('span', { class: 'tag-preview' });
    const updatePreview = () => {
      const n = user.value.trim();
      tagPreview.textContent = n ? `${n}#????` : '';
    };
    if (!isLogin) user.addEventListener('input', updatePreview);

    const form = h('form', { class: 'auth-form', autocomplete: 'on' },
      h('h1', null, isLogin ? 'Willkommen zurück!' : 'Account erstellen'),
      h('p', { class: 'sub' }, isLogin ? 'Schön, dich wiederzusehen. Melde dich an, um weiterzumachen.' : 'Nur Benutzername und Passwort – fertig. Deinen #Tag bekommst du automatisch.'),
      errorSlot,
      field(h('span', null, 'Benutzername', h('span', { class: 'req' }, ' *')), user,
        isLogin ? null : h('div', { class: 'field-hint' }, 'Andere können denselben Namen haben – dein Tag macht dich eindeutig. ', tagPreview)),
      field(h('span', null, 'Passwort', h('span', { class: 'req' }, ' *')), pw.wrap),
      pw2 ? field(h('span', null, 'Passwort wiederholen', h('span', { class: 'req' }, ' *')), pw2.wrap) : null,
      isLogin ? null : codeSlot,
      h('div', { class: 'auth-row' },
        h('label', { class: 'checkbox' }, remember, h('span', { class: 'box' }, icon('check')), 'Angemeldet bleiben')),
      submit,
      h('div', { class: 'switch-mode' },
        isLogin ? 'Neu bei Nexis? ' : 'Schon einen Account? ',
        h('button', { type: 'button', class: 'link-btn', onClick: () => { mode = isLogin ? 'register' : 'login'; render(); } }, isLogin ? 'Account erstellen' : 'Anmelden')),
      h('div', { class: 'notice' }, icon('lock'),
        h('span', null, `Verbunden mit ${info?.label || 'GitHub'}. Passwörter werden nur verschlüsselt (scrypt) gespeichert. Nutze trotzdem kein Passwort, das du woanders verwendest.`)));

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      errorSlot.replaceChildren();
      const name = user.value.trim();
      const pass = pw.input.value;
      if (!name || !pass) { errorSlot.replaceChildren(errorBox('Bitte Benutzername und Passwort eingeben.')); return; }
      if (!isLogin && pass !== pw2.input.value) { errorSlot.replaceChildren(errorBox('Die Passwörter stimmen nicht überein.')); pw2.input.focus(); return; }
      submit.disabled = true;
      submit.replaceChildren(h('div', { class: 'spinner' }));
      try {
        const me = isLogin ? await api('auth.login', name, pass, remember.checked) : await api('auth.register', name, pass, remember.checked, codeIn.value.trim());
        if (isLogin) onAuthed(me);
        else showWelcome(me);
      } catch (err) {
        errorSlot.replaceChildren(errorBox(err.message));
        submit.disabled = false;
        submit.replaceChildren(isLogin ? 'Anmelden' : 'Account erstellen');
      }
    });

    card.classList.remove('single');
    card.replaceChildren(form, sidePanel());
    if (!isLogin) {
      // Der Besitzer kann die Registrierung schließen oder einen Einladungscode verlangen
      api('auth.registration').then(({ mode }) => {
        if (mode === 'code') {
          codeSlot.replaceChildren(field(h('span', null, 'Einladungscode', h('span', { class: 'req' }, ' *')), codeIn, h('div', { class: 'field-hint' }, 'Den Code bekommst du vom Besitzer von Nexis.')));
        } else if (mode === 'closed') {
          codeSlot.replaceChildren(h('div', { class: 'form-error' }, icon('lock'), h('span', null, 'Die Registrierung ist gerade geschlossen. Frag den Besitzer von Nexis, wann sie wieder öffnet.')));
          submit.disabled = true;
        }
      }).catch(() => {});
    }
    setTimeout(() => user.focus(), 50);
  };

  const showWelcome = (me) => {
    card.classList.add('single');
    const go = h('button', { class: 'btn grad lg block', onClick: () => onAuthed(me, { fresh: true }) }, 'Los geht\'s', icon('sparkles'));
    card.replaceChildren(h('div', { class: 'auth-form' },
      h('h1', null, `Willkommen bei Nexis, ${me.username}! 🎉`),
      h('p', { class: 'sub' }, 'Dein Account ist erstellt. Das ist dein Nexis-Tag – damit können dich Freunde hinzufügen:'),
      h('div', { class: 'welcome-tag' }, me.username, h('span', { class: 'tag-num' }, `#${me.tag}`)),
      go));
    setTimeout(() => go.focus(), 50);
  };

  render();
}

// ---------------------------------------------------------------- Ersteinrichtung
export function renderSetup(root, { onDone, error, defaults }) {
  const owner = h('input', { class: 'input', placeholder: 'dein GitHub-Name', spellcheck: 'false', value: defaults?.owner || '' });
  const repo = h('input', { class: 'input', value: defaults?.repo || 'nexis-data', spellcheck: 'false' });
  const token = passwordInput({ placeholder: 'github_pat_…', spellcheck: 'false', autocomplete: 'off' });
  const errorSlot = h('div', null, error ? errorBox(error) : null);
  const submit = h('button', { class: 'btn grad lg block', type: 'submit' }, 'Verbinden');
  const form = h('form', { class: 'auth-form' },
    h('h1', null, 'Nexis einrichten'),
    h('p', { class: 'sub' }, 'Verbinde Nexis einmalig mit dem GitHub-Repository, in dem alle Daten gespeichert werden.'),
    h('ol', { class: 'setup-steps' },
      h('li', null, h('span', { class: 'num' }, '1'), h('span', null, 'Privates Repo anlegen (z. B. ', h('b', null, 'nexis-data'), ').')),
      h('li', null, h('span', { class: 'num' }, '2'), h('span', null, 'Einen ', h('a', { href: '#', onClick: (e) => { e.preventDefault(); api('shell.open', 'https://github.com/settings/personal-access-tokens/new'); } }, 'Fine-grained Token'), ' erstellen: nur dieses Repo, „Contents: Read and write“.')),
      h('li', null, h('span', { class: 'num' }, '3'), h('span', null, window.nexis?.platform === 'web'
        ? 'Unten eintragen – der Token wird nur in diesem Browser gespeichert. Noch einfacher: Lass dir vom Admin einen Einladungslink schicken.'
        : 'Unten eintragen – der Token wird verschlüsselt auf diesem PC gespeichert.'))),
    errorSlot,
    field('GitHub-Benutzer oder Organisation', owner),
    field('Repository', repo),
    field('Zugriffsschlüssel (Token)', token.wrap),
    submit);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorSlot.replaceChildren();
    submit.disabled = true;
    submit.replaceChildren(h('div', { class: 'spinner' }), 'Verbinde…');
    try {
      await api('config.save', { owner: owner.value, repo: repo.value, token: token.input.value });
      onDone();
    } catch (err) {
      errorSlot.replaceChildren(errorBox(err.message));
      submit.disabled = false;
      submit.replaceChildren('Verbinden');
    }
  });
  root.replaceChildren(h('div', { class: 'auth' }, background(), h('div', { class: 'auth-card single' }, form)));
  setTimeout(() => (owner.value ? token.input : owner).focus(), 50);
}

// ---------------------------------------------------------------- Keine Verbindung
export function renderConnError(root, info, { onRetry, onReset }) {
  const retry = h('button', { class: 'btn grad lg block' }, icon('refresh'), 'Erneut versuchen');
  retry.addEventListener('click', async () => {
    retry.disabled = true;
    retry.replaceChildren(h('div', { class: 'spinner' }));
    await onRetry();
  });
  root.replaceChildren(h('div', { class: 'auth' }, background(),
    h('div', { class: 'auth-card single' }, h('div', { class: 'auth-form' },
      h('h1', null, 'Keine Verbindung'),
      h('p', { class: 'sub' }, `Nexis konnte ${info.label || 'die Datenbank'} nicht erreichen.`),
      errorBox(info.error || 'Unbekannter Fehler'),
      retry,
      h('div', { class: 'switch-mode' }, 'Token abgelaufen oder anderes Repo? ',
        h('button', { class: 'link-btn', onClick: onReset }, 'Verbindung neu einrichten'))))));
}

export function renderBoot(root, text = 'Nexis startet…') {
  root.replaceChildren(h('div', { class: 'boot-screen' }, h('img', { class: 'logo', src: 'assets/logo.svg', alt: '' }), h('div', null, text)));
}
