// Pure helpers for the per-track button / label on the public show page and embed.
// No DOM — returns HTML strings so it can be unit-tested in Node.
import { esc, ICONS, SOURCE_LABELS } from './common.js';

const BUTTONS = {
  bandcamp: 'Buy on Bandcamp',
  youtube: 'Watch on YouTube',
  soundcloud: 'Listen on SoundCloud',
};
const LINK_OUT = ['apple_music', 'deezer', 'tidal', 'qobuz', 'audiomack', 'mixcloud', 'beatport', 'other_link'];
const PLAIN_LABELS = {
  from_my_drive: 'From Brett\'s drive',
  unreleased: 'Unreleased',
  physical: 'Played from vinyl / CD / cassette',
};
const SUPPORT_TEXT = 'Support the artist ↗';

/** Only absolute http(s) URLs are ever rendered as links. */
function safeUrl(u) {
  if (typeof u !== 'string' || !u.trim()) return null;
  try {
    const url = new URL(u.trim());
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/** What to show for one track: { label, icon, primary, plain, support, note }. */
export function trackLinks(t) {
  const source = t.source;
  const plain = PLAIN_LABELS[source] || null;
  let primary = null;
  if (!plain) {
    const href = safeUrl(t.play_url);
    const text = BUTTONS[source] || (LINK_OUT.includes(source) ? (source === 'other_link' ? 'Listen ↗' : `Listen on ${SOURCE_LABELS[source]} ↗`) : null);
    if (href && text) primary = { href, text };
  }
  const supportHref = safeUrl(t.support_url);
  const note = typeof t.source_note === 'string' && t.source_note.trim() ? t.source_note.trim() : null;
  return {
    label: SOURCE_LABELS[source] || '',
    icon: ICONS[source] || '',
    primary,
    plain,
    support: supportHref ? { href: supportHref, text: SUPPORT_TEXT } : null,
    note,
  };
}

const anchor = (cls, { href, text }) => `<a class="${cls}" href="${esc(href)}" target="_blank" rel="noopener">${esc(text)}</a>`;

// Screen-reader source name; skipped when the visible plain-text label already says it.
const srLabel = (l) => (l.plain || !l.label ? '' : `<span class="sr-only">${esc(l.label)}</span>`);

/** Right-hand column of a show-page row. `dur` is the already-formatted duration. */
export function trackSideHtml(t, dur) {
  const l = trackLinks(t);
  return `<span class="dur">${l.icon}<span class="d">${esc(dur)}</span>${srLabel(l)}</span>
          ${l.primary ? anchor('buy', l.primary) : ''}${l.plain ? `<span class="src-label">${esc(l.plain)}</span>` : ''}
          ${l.support ? anchor('support', l.support) : ''}`;
}

/** Small muted note shown under the track title (show page only). */
export function trackNoteHtml(t) {
  const { note } = trackLinks(t);
  return note ? `<div class="source-note">${esc(note)}</div>` : '';
}

/** Compact embed row: the label plus at most one link (buy/listen, else support). No note. */
export function trackSideCompactHtml(t, dur) {
  const l = trackLinks(t);
  const link = l.primary ? anchor('buy', l.primary) : l.support ? anchor('support', l.support) : '';
  return `<span class="dur">${l.icon}${esc(dur)}${srLabel(l)}</span>
              ${l.plain ? `<span class="src-label">${esc(l.plain)}</span>` : ''}${link}`;
}
