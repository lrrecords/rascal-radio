// Public-page track fields: getShowTracks columns and the per-source button/label helper.
import assert from 'node:assert';
import test from 'node:test';
import { getShowTracks } from '../lib/db.js';
import { trackLinks, trackSideHtml, trackSideCompactHtml, trackNoteHtml } from '../public/js/track-links.js';

test('getShowTracks selects support_url and source_note, never private_url', async () => {
  let sql = '';
  const rows = [{ id: 1, title: 'A', source: 'soundcloud' }];
  const db = { prepare(s) { sql = s; return { bind: () => ({ all: async () => ({ results: rows }) }) }; } };
  assert.strictEqual(await getShowTracks(db, 7), rows);
  assert.match(sql, /t\.support_url/);
  assert.match(sql, /t\.source_note/);
  assert.doesNotMatch(sql, /private_url/);
});

const base = { title: 'T', play_url: 'https://example.com/x' };
const BUTTON_TEXT = {
  bandcamp: 'Buy on Bandcamp',
  youtube: 'Watch on YouTube',
  soundcloud: 'Listen on SoundCloud',
  apple_music: 'Listen on Apple Music ↗',
  deezer: 'Listen on Deezer ↗',
  tidal: 'Listen on Tidal ↗',
  qobuz: 'Listen on Qobuz ↗',
  audiomack: 'Listen on Audiomack ↗',
  mixcloud: 'Listen on Mixcloud ↗',
  beatport: 'Listen on Beatport ↗',
  other_link: 'Listen on Other link ↗',
};

test('link sources get the right button text and no other source says "Watch on YouTube"', () => {
  for (const [source, text] of Object.entries(BUTTON_TEXT)) {
    const html = trackSideHtml({ ...base, source }, '3:00');
    assert.ok(html.includes(`>${text}</a>`), `${source} -> ${text}`);
    assert.strictEqual(html.includes('Watch on YouTube'), source === 'youtube', source);
    assert.match(html, /target="_blank" rel="noopener"/);
  }
});

test('no-link sources render a plain label and no <a>, even if a play_url slips through', () => {
  const labels = { from_my_drive: 'From Brett\'s drive', unreleased: 'Unreleased', physical: 'Played from vinyl / CD / cassette' };
  for (const [source, label] of Object.entries(labels)) {
    for (const render of [trackSideHtml, trackSideCompactHtml]) {
      const html = render({ ...base, source }, '3:00');
      assert.ok(!html.includes('<a'), `${source} has no anchor`);
      assert.ok(html.includes(esc(label)), `${source} shows label`);
    }
  }
});

test('never renders an anchor with an empty, missing or non-http href', () => {
  for (const play_url of [null, undefined, '', '   ', 'javascript:alert(1)', 'not a url']) {
    for (const render of [trackSideHtml, trackSideCompactHtml]) {
      const html = render({ source: 'soundcloud', play_url, support_url: play_url }, '');
      assert.ok(!html.includes('<a'), `play_url=${play_url}`);
      assert.ok(!/href=""/.test(html));
    }
  }
});

test('support link and source note', () => {
  const t = { ...base, source: 'bandcamp', support_url: 'https://artist.example/tip', source_note: 'Test <b>press</b>' };
  const full = trackSideHtml(t, '3:00');
  assert.ok(full.includes('>Support the artist ↗</a>'));
  assert.ok(full.includes('Buy on Bandcamp'));
  assert.strictEqual(trackNoteHtml(t), '<div class="source-note">Test &lt;b&gt;press&lt;/b&gt;</div>');
  assert.strictEqual(trackNoteHtml({ ...t, source_note: '  ' }), '');
});

test('embed row: at most one link — buy/listen wins, else support_url; never the note', () => {
  const t = { ...base, source: 'apple_music', support_url: 'https://artist.example/tip', source_note: 'secret note' };
  const withBoth = trackSideCompactHtml(t, '3:00');
  assert.strictEqual((withBoth.match(/<a /g) || []).length, 1);
  assert.ok(withBoth.includes('Listen on Apple Music ↗'));
  assert.ok(!withBoth.includes('secret note'));

  const supportOnly = trackSideCompactHtml({ ...t, source: 'unreleased', play_url: null }, '3:00');
  assert.strictEqual((supportOnly.match(/<a /g) || []).length, 1);
  assert.ok(supportOnly.includes('Unreleased') && supportOnly.includes('Support the artist ↗'));
});

test('trackLinks falls back to no icon for sources without one', () => {
  assert.strictEqual(trackLinks({ source: 'tidal', play_url: 'https://tidal.com/x' }).icon, '');
  assert.ok(trackLinks({ source: 'soundcloud' }).icon.includes('<svg'));
});

function esc(s) { return s.replace(/'/g, '&#39;'); }
