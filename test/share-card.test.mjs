// Share card tests: node --test (no canvas in Node, so drawCard runs against a stub context).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  drawCard, cardFilename, wrapLines, fitText, formatShowDate, buildZip, crc32, uniqueNames, SIZE,
  youTubeThumbId, youTubeThumbCandidates, letterboxBox,
} from '../public/admin/share-card.js';

/** Minimal 2D context: text width = chars × 0.6 × font size. Records fillText calls. */
function stubCtx() {
  const calls = [];
  return {
    calls,
    font: '10px sans-serif', fillStyle: '#000', textAlign: 'left', textBaseline: 'alphabetic',
    measureText(t) { return { width: [...t].length * 0.6 * Number(/(\d+)px/.exec(this.font)[1]) }; },
    fillRect(...a) { calls.push(['fillRect', ...a]); },
    drawImage(...a) { calls.push(['drawImage', ...a]); },
    fillText(t, x, y) { calls.push(['fillText', t, x, y, this.font]); },
  };
}
const texts = (ctx) => ctx.calls.filter((c) => c[0] === 'fillText');
const base = { artist: 'Robot God', title: 'Soldier of Love', showTitle: 'Rascal Radio - Nov 26', showDate: '2026-11-26' };

// ---------- filename ----------
test('filename: "<artist> - <title> - Rascal Radio.png"', () => {
  assert.equal(cardFilename(base), 'Robot God - Soldier of Love - Rascal Radio.png');
});

test('filename strips / \\ : * ? " < > | and control characters', () => {
  const f = cardFilename({ artist: 'AC/DC\\x', title: 'What? "Is" <This>: a*b|c\n\ttab' });
  assert.equal(f, 'AC DC x - What Is This a b c tab - Rascal Radio.png');
  assert.doesNotMatch(f, /[/\\:*?"<>|\u0000-\u001f]/);
});

test('filename handles missing artist/title and leading dots', () => {
  assert.equal(cardFilename({}), 'Unknown artist - Rascal Radio.png');
  assert.equal(cardFilename({ artist: '...hidden', title: '' }), 'hidden - Rascal Radio.png');
  assert.equal(cardFilename({ artist: '???', title: 'Song' }), 'Unknown artist - Song - Rascal Radio.png');
});

test('filename keeps unicode and caps very long names', () => {
  assert.equal(cardFilename({ artist: 'Björk', title: 'Jóga' }), 'Björk - Jóga - Rascal Radio.png');
  assert.ok(cardFilename({ artist: 'x'.repeat(200), title: 'y'.repeat(200) }).length < 230);
});

// ---------- wrapping ----------
test('long artist names wrap to at most 3 lines and fit the width', () => {
  const ctx = stubCtx();
  for (const name of [
    'The Extraordinarily Long Named Psychedelic Garage Rock Ensemble Of Northern Tasmania And Friends',
    'A'.repeat(200),
    Array.from({ length: 40 }, (_, i) => `Word${i}`).join(' '),
  ]) {
    const r = fitText(ctx, name, { maxWidth: 920, maxLines: 3, maxSize: 140, minSize: 56 });
    assert.ok(r.lines.length >= 1 && r.lines.length <= 3, `${r.lines.length} lines`);
    ctx.font = `700 ${r.size}px x`;
    for (const l of r.lines) assert.ok(ctx.measureText(l).width <= 920, `too wide: ${l}`);
  }
});

test('short names stay big; longer names shrink before wrapping past 3 lines', () => {
  const ctx = stubCtx();
  const short = fitText(ctx, 'MOTSUS', { maxWidth: 920, maxLines: 3, maxSize: 140, minSize: 56 });
  assert.equal(short.size, 140);
  assert.deepEqual(short.lines, ['MOTSUS']);
  const longer = fitText(ctx, 'The Very Long Band Name Collective Featuring Everybody', { maxWidth: 920, maxLines: 3, maxSize: 140, minSize: 56 });
  assert.ok(longer.size < 140 && longer.lines.length <= 3);
});

test('text that cannot fit at the minimum size is cut with an ellipsis', () => {
  const ctx = stubCtx();
  const r = fitText(ctx, 'word '.repeat(200), { maxWidth: 920, maxLines: 3, maxSize: 96, minSize: 40 });
  assert.equal(r.lines.length, 3);
  assert.match(r.lines[2], /…$/);
});

test('wrapLines breaks words longer than a line', () => {
  const ctx = stubCtx();
  ctx.font = '700 100px x'; // 60px per char → 15 chars per 920px
  const lines = wrapLines(ctx, 'B'.repeat(40), 920);
  assert.deepEqual(lines.map((l) => l.length), [15, 15, 10]);
});

// ---------- drawCard ----------
test('drawCard draws the required text', () => {
  const ctx = stubCtx();
  drawCard(ctx, base, { logo: {} });
  const all = texts(ctx).map((c) => c[1]).join('\n');
  for (const s of ['PLAYED ON RASCAL RADIO', 'Robot God', 'Soldier of Love', 'Rascal Radio - Nov 26 · 26 Nov 2026', 'rascalradio.lrrecords.com.au']) {
    assert.ok(all.includes(s), `missing ${s}`);
  }
  assert.ok(!/spotify/i.test(all));
});

test('drawCard does not throw with missing art, empty title or 200-char names', () => {
  const cases = [
    {},
    { artist: 'X', title: '' },
    { artist: '', title: '', showTitle: '', showDate: '' },
    { artist: null, title: undefined, showDate: 'not a date' },
    { ...base, artUrl: 'https://example.com/a.jpg' }, // URL given but no loaded art → no-art layout
    { artist: 'A'.repeat(200), title: 'T'.repeat(200), showTitle: 'S'.repeat(200), showDate: '2026-11-26' },
    { artist: 'Long '.repeat(40), title: 'Title '.repeat(40), showTitle: 'Show '.repeat(40), showDate: '2026-11-26' },
  ];
  for (const data of cases) {
    for (const assets of [{}, { art: {} }, { art: {}, logo: {} }]) {
      const ctx = stubCtx();
      const r = drawCard(ctx, data, assets);
      assert.ok(r.artist.lines.length >= 1 && r.artist.lines.length <= 3);
      for (const [, , x, y] of texts(ctx)) assert.ok(x >= 0 && x < SIZE && y > 0 && y <= SIZE, `off-card text at ${x},${y}`);
    }
  }
});

test('drawCard: art is drawn only when given; text stays below it', () => {
  const noArt = stubCtx();
  assert.equal(drawCard(noArt, base).withArt, false);
  assert.equal(noArt.calls.filter((c) => c[0] === 'drawImage').length, 0);

  const withArt = stubCtx();
  const art = { art: true };
  assert.equal(drawCard(withArt, { ...base, artist: 'A'.repeat(200) }, { art }).withArt, true);
  const img = withArt.calls.find((c) => c[0] === 'drawImage' && c[1] === art);
  assert.ok(img && img[4] === img[5], 'art drawn square');
  const artBottom = img[3] + img[5];
  const artistLine = texts(withArt).find((c) => c[1].startsWith('A'));
  assert.ok(artistLine[3] > artBottom, 'artist below art');
  const show = texts(withArt).find((c) => c[1].startsWith('Rascal Radio - Nov'));
  for (const c of texts(withArt).filter((t) => /^[AT]/.test(t[1]))) assert.ok(c[3] < show[3] - 32, 'hero overlaps the show line');
});

test('drawCard centre-crops non-square art instead of stretching it', () => {
  const ctx = stubCtx();
  const art = { naturalWidth: 480, naturalHeight: 360 };
  drawCard(ctx, base, { art });
  const c = ctx.calls.find((x) => x[0] === 'drawImage' && x[1] === art);
  assert.deepEqual(c.slice(2, 6), [60, 0, 360, 360]); // source: centred 360×360
  assert.equal(c[8], c[9]); // destination stays square
});

test('formatShowDate', () => {
  assert.equal(formatShowDate('2026-11-26'), '26 Nov 2026');
  assert.equal(formatShowDate('2026-01-05'), '5 Jan 2026');
  assert.equal(formatShowDate(''), '');
  assert.equal(formatShowDate(null), '');
  assert.equal(formatShowDate('soon'), 'soon');
});

// ---------- zip ----------
test('crc32 matches the standard value', () => {
  assert.equal(crc32(new TextEncoder().encode('hello')), 0x3610a686);
});

test('buildZip writes a valid stored zip', () => {
  const files = [
    { name: 'a.png', data: new Uint8Array([1, 2, 3]) },
    { name: 'Björk - Jóga - Rascal Radio.png', data: new TextEncoder().encode('hello') },
  ];
  const z = buildZip(files, new Date(2026, 10, 26, 12, 0, 0));
  const v = new DataView(z.buffer);
  assert.equal(v.getUint32(0, true), 0x04034b50);
  const eocd = z.length - 22;
  assert.equal(v.getUint32(eocd, true), 0x06054b50);
  assert.equal(v.getUint16(eocd + 10, true), 2);
  const cdOffset = v.getUint32(eocd + 16, true);
  assert.equal(v.getUint32(cdOffset, true), 0x02014b50);
  assert.equal(v.getUint32(cdOffset + 16, true), crc32(files[0].data));
});

test('uniqueNames de-duplicates within a zip', () => {
  assert.deepEqual(uniqueNames(['a.png', 'b.png', 'A.png', 'a.png']), ['a.png', 'b.png', 'A (2).png', 'a (3).png']);
});

// ---------- YouTube thumbnails ----------
test('youTubeThumbId reads ids from thumbnail URLs only', () => {
  assert.equal(youTubeThumbId('https://i.ytimg.com/vi/5dBJbXo5GB4/hqdefault.jpg'), '5dBJbXo5GB4');
  assert.equal(youTubeThumbId('https://img.youtube.com/vi/dQw4w9WgXcQ/0.jpg'), 'dQw4w9WgXcQ');
  assert.equal(youTubeThumbId('https://i.ytimg.com/vi_webp/dQw4w9WgXcQ/sddefault.webp'), 'dQw4w9WgXcQ');
  assert.equal(youTubeThumbId('https://f4.bcbits.com/img/a1_10.jpg'), null);
  assert.equal(youTubeThumbId('https://evil.com/vi/dQw4w9WgXcQ/hq.jpg'), null);
  assert.equal(youTubeThumbId('nope'), null);
});

test('YouTube art tries maxres, then sd, then hq, then the stored URL', () => {
  assert.deepEqual(youTubeThumbCandidates('https://i.ytimg.com/vi/5dBJbXo5GB4/hqdefault.jpg'), [
    'https://i.ytimg.com/vi/5dBJbXo5GB4/maxresdefault.jpg',
    'https://i.ytimg.com/vi/5dBJbXo5GB4/sddefault.jpg',
    'https://i.ytimg.com/vi/5dBJbXo5GB4/hqdefault.jpg',
  ]);
  assert.deepEqual(youTubeThumbCandidates('https://f4.bcbits.com/img/a1_10.jpg'), ['https://f4.bcbits.com/img/a1_10.jpg']);
});

/** RGBA image filled with `fill`, then paint(x, y) → [r,g,b] overrides. */
function pixels(w, h, paint) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = paint(x, y); const i = (y * w + x) * 4;
    d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
  }
  return d;
}

test('letterboxBox trims black bars from a 4:3 thumbnail of a 16:9 frame', () => {
  // 480x360 with 45px near-black bars (JPEG noise up to 12) around a mid-grey picture
  const d = pixels(480, 360, (x, y) => (y < 45 || y >= 315 ? [(x * 7) % 13, 3, 5] : [120, 90, 60]));
  assert.deepEqual(letterboxBox(d, 480, 360), { x: 0, y: 45, w: 480, h: 270 });
});

test('letterboxBox trims pillarbox bars (vertical video)', () => {
  const d = pixels(480, 360, (x) => (x < 100 || x >= 380 ? [0, 0, 0] : [200, 200, 200]));
  assert.deepEqual(letterboxBox(d, 480, 360, { maxFrac: 0.25 }), { x: 100, y: 0, w: 280, h: 360 });
});

test('letterboxBox leaves dark artwork with lighter specks alone', () => {
  const d = pixels(300, 300, (x, y) => ((x * 31 + y * 17) % 20 === 0 ? [90, 80, 70] : [8, 8, 8]));
  assert.deepEqual(letterboxBox(d, 300, 300), { x: 0, y: 0, w: 300, h: 300 });
});

test('letterboxBox never trims more than maxFrac per side (all-black image)', () => {
  const d = pixels(100, 100, () => [0, 0, 0]);
  const box = letterboxBox(d, 100, 100);
  assert.ok(box.w >= 60 && box.h >= 60, JSON.stringify(box));
});
