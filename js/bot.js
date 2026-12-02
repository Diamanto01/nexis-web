// Nexi – der Test-Buddy. Läuft komplett lokal (kein GitHub-Traffic), Chatverlauf im Gerätespeicher.
import { state, emit, BOT_ID, displayName } from './state.js';

const dayKey = (ts) => new Date(ts).toISOString().slice(0, 10);
const genId = () => `bot${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const key = () => `nexis.bot.${state.me.id}`;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const MAX_STORED_IMAGE = 1.5 * 1024 * 1024;

export const botDmId = () => [state.me.id, BOT_ID].sort().join('_');

function load() {
  try { return JSON.parse(localStorage.getItem(key()) || '[]'); } catch { return []; }
}
function save(msgs) {
  // Gerätespeicher ist begrenzt: notfalls die ältesten Nachrichten / Bilder verwerfen
  let list = msgs.slice(-500);
  for (let i = 0; i < 5; i++) {
    try { localStorage.setItem(key(), JSON.stringify(list)); return; } catch {
      list = list.map((m, idx) => (idx < list.length - 20 && m.attachment?.dataUrl ? { ...m, attachment: { ...m.attachment, dataUrl: null } } : m)).slice(-Math.floor(list.length * 0.7));
    }
  }
}

export function botDays() { return [...new Set(load().map((m) => dayKey(m.ts)))].sort(); }
export function botDay(day) { return load().filter((m) => dayKey(m.ts) === day); }

function publish(day) {
  emit('bot-message', { dmId: botDmId(), otherId: BOT_ID, day, messages: botDay(day) });
}

function push(msg) {
  const msgs = load();
  msgs.push(msg);
  save(msgs);
  return dayKey(msg.ts);
}

export function botEdit(id, content) {
  const msgs = load();
  const m = msgs.find((x) => x.id === id);
  if (!m) return null;
  m.content = content;
  m.edited = Date.now();
  save(msgs);
  return m;
}

export function botDelete(id) {
  save(load().filter((x) => x.id !== id));
}

export function botClear() {
  localStorage.removeItem(key());
}

/** Begrüßung beim allerersten Login. */
export function ensureBotWelcome() {
  const flag = `nexis.bot.welcomed.${state.me.id}`;
  if (localStorage.getItem(flag)) return;
  localStorage.setItem(flag, '1');
  if (load().length) return;
  push({
    id: genId(),
    author: BOT_ID,
    ts: Date.now(),
    content: `Hey ${displayName(state.me)}! 👋 Ich bin **Nexi**, dein Test-Buddy.\nSolange du noch keine Freunde hast, kannst du mit mir alles ausprobieren: schreiben, Bilder schicken und sogar **anrufen** 📞\nSchreib einfach **hilfe**, dann zeige ich dir, was ich kann.`,
  });
}

/** Eigene Nachricht an Nexi speichern und Antwort planen. */
export function botSend({ content, attachment }) {
  const msg = { id: genId(), author: state.me.id, content: content || '', ts: Date.now() };
  if (attachment) {
    msg.attachment = { name: attachment.name, type: attachment.type, size: attachment.size, width: attachment.width, height: attachment.height };
    if (attachment.dataUrl && attachment.size <= MAX_STORED_IMAGE) msg.attachment.dataUrl = attachment.dataUrl;
  }
  const day = push(msg);
  scheduleReply(msg);
  return { dmId: botDmId(), day, message: msg };
}

/** Anruf-Eintrag nach einem Anruf mit Nexi. */
export function botLogCall(duration, video) {
  const msg = { id: genId(), author: state.me.id, ts: Date.now(), content: '', type: 'call', call: { status: duration > 0 ? 'ended' : 'missed', duration, video: !!video } };
  publish(push(msg));
  if (duration > 0) {
    setTimeout(() => botSay(pick([
      `Danke fürs Anrufen! ${duration >= 20 ? 'War schön mit dir zu quatschen 😄' : 'Kurz, aber knackig ⚡'}`,
      'Dein Mikro funktioniert – jetzt kannst du auch echte Freunde anrufen! 🎉',
    ])), 900);
  }
}

function botSay(content) {
  publish(push({ id: genId(), author: BOT_ID, ts: Date.now(), content }));
}

function scheduleReply(userMsg) {
  const reply = replyFor(userMsg);
  if (!reply) return;
  const delay = Math.min(2600, 700 + reply.length * 12);
  setTimeout(() => emit('typing', { dmId: botDmId(), userId: BOT_ID, on: true }), 350);
  setTimeout(() => {
    emit('typing', { dmId: botDmId(), userId: BOT_ID, on: false });
    botSay(reply);
  }, 350 + delay);
}

const JOKES = [
  'Warum können Geister so schlecht lügen? – Weil man durch sie hindurchsieht. 👻',
  'Was macht ein Pirat am Computer? – Er drückt die Enter-Taste. 🏴‍☠️',
  'Treffen sich zwei Magnete. Sagt der eine: „Was soll ich heute bloß anziehen?“ 🧲',
  'Warum nehmen Programmierer immer eine Brille? – Weil sie nicht C# können. 🤓',
  'Was ist grün und klopft an die Tür? – Ein Klopfsalat. 🥬',
  'Wie nennt man einen Bumerang, der nicht zurückkommt? – Stock. 🪃',
  'Ich wollte einen Witz über UDP erzählen, aber ich weiß nicht, ob er ankommt. 📡',
];

const FALLBACK = [
  'Spannend! Erzähl mir mehr 😊',
  'Haha, verstehe 😄',
  'Ich bin nur ein kleiner Test-Buddy, aber ich höre dir zu! 👂',
  'Interessant! Probier auch mal, mich anzurufen – oben rechts beim 📞.',
  'Tipp: Unter „Freund hinzufügen“ kannst du echte Freunde mit Name#1234 einladen. 💜',
  'Wusstest du? Mit **Strg + K** findest du jede Unterhaltung blitzschnell.',
  'Tipp: In den Einstellungen unter **Darstellung** kannst du Nexis komplett umgestalten 🎨',
];

function replyFor(m) {
  const name = displayName(state.me);
  if (m.attachment) {
    return m.attachment.type?.startsWith('image/')
      ? pick(['Wow, schönes Bild! 🖼️', 'Ui, das gefällt mir! 😍', 'Bild angekommen ✅ – Uploads funktionieren!'])
      : `Datei „${m.attachment.name}“ angekommen 📎`;
  }
  const t = (m.content || '').trim();
  const low = t.toLowerCase();
  if (!t) return null;
  if (/^echo\s+/i.test(t)) return t.replace(/^echo\s+/i, '');
  if (/^(hallo|hi|hey|moin|servus|huhu|yo|guten (morgen|tag|abend)|hello)\b/.test(low)) return `Hey ${name}! 👋 Schön, dass du da bist. Schreib **hilfe**, wenn du wissen willst, was ich kann.`;
  if (/(hilfe|help|befehle|was kannst du)/.test(low)) {
    return [
      'Das kann ich: 🤖',
      '• **witz** – ich erzähle einen Witz',
      '• **würfel** / **münze** – Zufall gefällig?',
      '• **zeit** / **datum** – was ist heute?',
      '• **formatierung** – zeigt dir, wie du Text gestaltest',
      '• **echo** _Text_ – ich wiederhole deinen Text',
      '• **anruf** – so testest du Sprach- und Videoanrufe',
      '• Schick mir ein Bild – ich sage dir, ob es ankommt',
    ].join('\n');
  }
  if (/wie geht.?s|wie gehts|alles gut|wie läuft/.test(low)) return pick(['Mir geht\'s super – ich bestehe ja nur aus Code 😄 Und dir?', 'Bestens! Meine Bits sind gut sortiert 🤖 Wie geht\'s dir?']);
  if (/(gut|super|toll|prima|klasse)( und dir)?[.!]*$/.test(low) && low.length < 30) return 'Freut mich zu hören! 😊';
  if (/witz|lustig|joke/.test(low)) return pick(JOKES);
  if (/würfel|wuerfel|dice/.test(low)) return `🎲 Du hast eine **${1 + Math.floor(Math.random() * 6)}** gewürfelt!`;
  if (/münze|muenze|coin/.test(low)) return `🪙 **${Math.random() < 0.5 ? 'Kopf' : 'Zahl'}!**`;
  if (/(uhr|zeit|spät)/.test(low)) return `🕒 Es ist ${new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr.`;
  if (/(datum|welcher tag|heute)/.test(low)) return `📅 Heute ist ${new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}.`;
  if (/(formatier|markdown|fett|kursiv)/.test(low)) {
    return 'So gestaltest du Text:\n**fett** → `**fett**`\n*kursiv* → `*kursiv*`\n__unterstrichen__ → `__unterstrichen__`\n~~durchgestrichen~~ → `~~durchgestrichen~~`\n||Spoiler|| → `||Spoiler||`\n> Zitat → `> Zitat`\nUnd Code-Blöcke mit drei Backticks:\n```\nconsole.log("Hallo Nexis!");\n```';
  }
  if (/(anruf|telefon|call|anrufen|mikro|kamera)/.test(low)) return 'Klick oben rechts auf 📞 (Sprache) oder 🎥 (Video). Ich nehme sofort ab, begrüße dich und spiele dir deine Stimme eine Sekunde später zurück – perfekt, um Mikrofon und Kamera zu testen! 🎧';
  if (/(danke|thx|thanks|merci)/.test(low)) return pick(['Gern geschehen! 💜', 'Immer doch! 😊', 'Kein Ding! 🤖']);
  if (/(wer bist du|was bist du|bist du ein bot)/.test(low)) return 'Ich bin Nexi, der eingebaute Test-Buddy von Nexis 🤖 Jeder hat mich als Freund – damit niemand allein testen muss.';
  if (/(tschüss|tschau|bye|ciao|bis später|gute nacht)/.test(low)) return pick(['Bis bald! 👋', 'Mach\'s gut! 💜', 'Tschüss – ich bin hier, wenn du mich brauchst!']);
  if (/(liebe dich|mag dich|bester bot)/.test(low)) return 'Aww 🥹 Ich mag dich auch!';
  if (/^\p{Extended_Pictographic}/u.test(t) && t.length <= 8) return pick(['😄', '🔥', '💜', '🙌', '😎', '✨']);
  if (t.endsWith('?')) return pick(['Gute Frage! 🤔 Da bin ich als kleiner Bot leider überfragt.', 'Hmm… frag mich lieber nach einem **witz** 😄', 'Das weiß ich nicht, aber ich weiß, wie man würfelt: schreib **würfel** 🎲']);
  return pick(FALLBACK);
}
