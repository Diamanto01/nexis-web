// Sicheres Mini-Markdown: erst escapen, dann nur eigene Tags einsetzen.
import { escapeHtml } from './dom.js';

const URL_RE = /\bhttps?:\/\/[^\s<]+[^\s<.,:;"')\]!?]/g;

function inline(text) {
  // text ist bereits escaped
  return text
    .replace(/`([^`\n]+)`/g, (_, c) => `\u0000code${btoa(unescape(encodeURIComponent(c)))}\u0000`)
    .replace(/\|\|(.+?)\|\|/g, '<span class="spoiler" data-spoiler>$1</span>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/__(.+?)__/g, '<u>$1</u>')
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,!?]|$)/g, '$1<em>$2</em>')
    .replace(/~~(.+?)~~/g, '<s>$1</s>')
    .replace(URL_RE, (url) => `<a href="${url}" data-ext="1">${url}</a>`)
    .replace(/\u0000code([A-Za-z0-9+/=]*)\u0000/g, (_, b) => `<code>${decodeURIComponent(escape(atob(b)))}</code>`);
}

export function renderMarkdown(src) {
  const parts = String(src).split(/```/);
  let html = '';
  parts.forEach((part, i) => {
    if (i % 2 === 1 && i < parts.length - 1) {
      const code = part.replace(/^[\w+-]*\n/, '').replace(/\n$/, '');
      html += `<pre><code>${escapeHtml(code)}</code></pre>`;
    } else {
      const text = i % 2 === 1 ? `\`\`\`${part}` : part;
      html += escapeHtml(text)
        .split('\n')
        .map((line) => (line.startsWith('&gt; ') ? `<blockquote>${inline(line.slice(5))}</blockquote>` : inline(line)))
        .join('\n')
        .replace(/<\/blockquote>\n/g, '</blockquote>');
    }
  });
  return html;
}

const EMOJI_ONLY = /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|‍|️|\s){1,24}$/u;
export function isEmojiOnly(text) {
  const t = String(text).trim();
  return t.length > 0 && t.length <= 24 && EMOJI_ONLY.test(t) && /\p{Extended_Pictographic}/u.test(t);
}

/** Klicks auf Links und Spoiler in gerendertem Markdown behandeln. */
export function handleRichClick(e, openExternal) {
  const a = e.target.closest('a[data-ext]');
  if (a) {
    e.preventDefault();
    openExternal(a.getAttribute('href'));
    return true;
  }
  const sp = e.target.closest('[data-spoiler]');
  if (sp) { sp.classList.add('shown'); return true; }
  return false;
}

export const EMOJIS = [
  '😀', '😁', '😂', '🤣', '😊', '😍', '🥰', '😘', '😎', '🤩', '🥳', '😇', '🙂', '😉', '😌', '😴',
  '🤔', '🤨', '😐', '🙄', '😏', '😬', '😮', '😱', '😢', '😭', '😤', '😡', '🤯', '🥺', '😳', '🤗',
  '🤫', '🤭', '🫡', '😈', '💀', '👻', '🤖', '👽', '💩', '🙈', '🙉', '🙊', '🐱', '🐶', '🦊', '🐸',
  '👍', '👎', '👏', '🙌', '🙏', '🤝', '✌️', '🤞', '👌', '🤙', '💪', '👋', '🫶', '👀', '🧠', '🔥',
  '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '💔', '💯', '✨', '⭐', '🌈', '⚡', '💥', '🎉',
  '🎮', '🕹️', '🎧', '🎵', '🎬', '📸', '💻', '📱', '☕', '🍕', '🍔', '🍟', '🍿', '🍩', '🍺', '🥤',
  '⚽', '🏀', '🏆', '🚀', '🌙', '☀️', '🌊', '🍀', '✅', '❌', '❓', '❗', '⏰', '📌', '🎁', '💎',
];
