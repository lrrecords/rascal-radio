// Tests for multi-source support: source detection, Spotify rejection, playability, and admin API validation.
import assert from 'node:assert';
import test from 'node:test';
import { detectSource, isSpotify, isPreviewOnly, refusalMessage, resolveUrl, SPOTIFY_MESSAGE } from '../lib/resolve.js';
import { PREVIEW_ONLY_SOURCES, PREVIEW_ONLY_MESSAGE, VALID_SOURCES, SOURCE_LABELS } from '../lib/sources.js';
import { trackInput } from '../lib/db.js';
import { onRequestPost as resolveHandler } from '../functions/api/resolve.js';
import { onRequestPost as createTrack } from '../functions/api/admin/tracks/index.js';
import { onRequestPut as updateTrack } from '../functions/api/admin/tracks/[id].js';

// Source detection tests
test('detectSource - all source types', async (t) => {
  // Link sources
  assert.deepStrictEqual(detectSource('https://artist.bandcamp.com/track/song').source, 'bandcamp');
  assert.deepStrictEqual(detectSource('https://www.bandcamp.com/artist').source, 'bandcamp');
  assert.deepStrictEqual(detectSource('https://youtube.com/watch?v=abc123').source, 'youtube');
  assert.deepStrictEqual(detectSource('https://www.youtube.com/watch?v=abc123').source, 'youtube');
  assert.deepStrictEqual(detectSource('https://youtu.be/abc123').source, 'youtube');
  assert.deepStrictEqual(detectSource('https://music.youtube.com/watch?v=abc123').source, 'youtube');
  assert.deepStrictEqual(detectSource('https://soundcloud.com/artist/track').source, 'soundcloud');
  assert.deepStrictEqual(detectSource('https://www.soundcloud.com/artist/track').source, 'soundcloud');
  assert.deepStrictEqual(detectSource('https://music.apple.com/us/album/123').source, 'apple_music');
  assert.deepStrictEqual(detectSource('https://itunes.apple.com/us/album/123').source, 'apple_music');
  assert.deepStrictEqual(detectSource('https://deezer.com/track/123').source, 'deezer');
  assert.deepStrictEqual(detectSource('https://link.deezer.com/track/123').source, 'deezer');
  assert.deepStrictEqual(detectSource('https://deezer.page.link/abc').source, 'deezer');
  assert.deepStrictEqual(detectSource('https://tidal.com/browse/track/123').source, 'tidal');
  assert.deepStrictEqual(detectSource('https://listen.tidal.com/track/123').source, 'tidal');
  assert.deepStrictEqual(detectSource('https://qobuz.com/us-en/album/123').source, 'qobuz');
  assert.deepStrictEqual(detectSource('https://open.qobuz.com/track/123').source, 'qobuz');
  assert.deepStrictEqual(detectSource('https://audiomack.com/artist/song').source, 'audiomack');
  assert.deepStrictEqual(detectSource('https://mixcloud.com/artist/mix/').source, 'mixcloud');
  assert.deepStrictEqual(detectSource('https://beatport.com/track/123').source, 'beatport');
  assert.deepStrictEqual(detectSource('https://example.com/some-link').source, 'other_link');

  // Private services
  assert.deepStrictEqual(detectSource('https://drive.google.com/file/d/abc123/view').source, 'private');
  assert.deepStrictEqual(detectSource('https://docs.google.com/document/d/abc123/edit').source, 'private');
  assert.deepStrictEqual(detectSource('https://dropbox.com/s/abc123/file.mp3').source, 'private');
  assert.deepStrictEqual(detectSource('https://www.dropbox.com/s/abc123/file.mp3').source, 'private');
  assert.deepStrictEqual(detectSource('https://wetransfer.com/downloads/abc123').source, 'private');
  assert.deepStrictEqual(detectSource('https://we.tl/t-abc123').source, 'private');
  assert.deepStrictEqual(detectSource('https://masv.io/files/abc123').source, 'private');

  // SoundCloud secret link (private)
  assert.deepStrictEqual(detectSource('https://soundcloud.com/artist/track/s-AbC12dE').source, 'private');
  assert.strictEqual(detectSource('https://soundcloud.com/artist/track/s-AbC12dE').isPrivate, true);

  // SoundCloud short link
  assert.deepStrictEqual(detectSource('https://on.soundcloud.com/abc123').source, 'soundcloud_short');

  // Invalid URLs throw
  assert.throws(() => detectSource('not a url'), /not a valid URL/);
  assert.throws(() => detectSource('ftp://example.com'), /http\(s\) links/);
  assert.throws(() => detectSource(''), /not a valid URL/);
});

test('isSpotify - all Spotify forms', async (t) => {
  // URLs
  assert.strictEqual(isSpotify('https://open.spotify.com/track/123'), true);
  assert.strictEqual(isSpotify('https://www.open.spotify.com/track/123'), true);
  assert.strictEqual(isSpotify('https://play.spotify.com/track/123'), true);
  assert.strictEqual(isSpotify('https://www.play.spotify.com/track/123'), true);
  assert.strictEqual(isSpotify('https://spotify.link/abc123'), true);
  assert.strictEqual(isSpotify('https://www.spotify.link/abc123'), true);
  assert.strictEqual(isSpotify('https://spoti.fi/abc123'), true);

  // URIs
  assert.strictEqual(isSpotify('spotify:track:123'), true);
  assert.strictEqual(isSpotify('spotify:album:456'), true);

  // Case insensitive
  assert.strictEqual(isSpotify('HTTPS://OPEN.SPOTIFY.COM/TRACK/123'), true);
  assert.strictEqual(isSpotify('SPOTIFY:TRACK:123'), true);

  // Non-Spotify
  assert.strictEqual(isSpotify('https://bandcamp.com/track/123'), false);
  assert.strictEqual(isSpotify('https://youtube.com/watch?v=abc'), false);
  assert.strictEqual(isSpotify('https://soundcloud.com/artist/track'), false);
  assert.strictEqual(isSpotify(null), false);
  assert.strictEqual(isSpotify(''), false);
});

test('isSpotify - rejects empty/null', async (t) => {
  assert.strictEqual(isSpotify(null), false);
  assert.strictEqual(isSpotify(undefined), false);
  assert.strictEqual(isSpotify(''), false);
});


// ---------- preview-only services are refused ----------
const PREVIEW_ONLY_URLS = {
  apple_music: 'https://music.apple.com/us/album/some-album/123?i=456',
  tidal: 'https://tidal.com/browse/track/123',
  deezer: 'https://www.deezer.com/track/123',
  qobuz: 'https://open.qobuz.com/track/123',
  beatport: 'https://www.beatport.com/track/some-track/123',
};

function fakeEnv() {
  const calls = [];
  const stmt = { bind: () => stmt, first: async () => null, run: async () => ({ meta: { changes: 1 } }), all: async () => ({ results: [] }) };
  return { calls, DB: { prepare: (sql) => { calls.push(sql); return stmt; } } };
}
const post = (body) => new Request('https://x.test/api', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
const put = (body) => new Request('https://x.test/api', { method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });

test('preview-only sources are no longer valid sources', () => {
  for (const s of PREVIEW_ONLY_SOURCES) {
    assert.ok(!VALID_SOURCES.includes(s), s);
    assert.ok(!(s in SOURCE_LABELS), s);
    assert.strictEqual(trackInput({ title: 'T', source: s }).source, null, s);
  }
  for (const s of ['bandcamp', 'youtube', 'soundcloud', 'audiomack', 'mixcloud', 'other_link', 'from_my_drive', 'unreleased', 'physical']) {
    assert.ok(VALID_SOURCES.includes(s), s);
  }
});

test('preview-only URLs are still detected, and refused by refusalMessage', () => {
  for (const [source, url] of Object.entries(PREVIEW_ONLY_URLS)) {
    assert.strictEqual(detectSource(url).source, source);
    assert.strictEqual(isPreviewOnly(url), true, source);
    for (const field of ['play_url', 'private_url', 'support_url']) {
      assert.strictEqual(refusalMessage({ [field]: url }), PREVIEW_ONLY_MESSAGE, `${source} ${field}`);
    }
    assert.strictEqual(refusalMessage({ source }), PREVIEW_ONLY_MESSAGE, `${source} as source`);
  }
  assert.strictEqual(refusalMessage({ play_url: 'https://open.spotify.com/track/1' }), SPOTIFY_MESSAGE);
  assert.strictEqual(refusalMessage({ source: 'bandcamp', play_url: 'https://a.bandcamp.com/track/b' }), null);
  assert.strictEqual(refusalMessage({ source: 'other_link', play_url: 'https://example.com/x' }), null);
  assert.strictEqual(isPreviewOnly('not a url'), false);
});

test('refusal wording is exact', () => {
  assert.strictEqual(
    PREVIEW_ONLY_MESSAGE,
    'Rascal Radio needs the full song. This service only plays previews, so please use Bandcamp, YouTube, SoundCloud, or send the file.',
  );
});

test('POST /api/resolve refuses each preview-only service', async () => {
  for (const [source, url] of Object.entries(PREVIEW_ONLY_URLS)) {
    const res = await resolveHandler({ request: post({ url }) });
    assert.strictEqual(res.status, 422, source);
    assert.strictEqual((await res.json()).error, PREVIEW_ONLY_MESSAGE, source);
  }
});

test('resolveUrl itself refuses preview-only links', async () => {
  for (const url of Object.values(PREVIEW_ONLY_URLS)) {
    await assert.rejects(resolveUrl(url), (e) => e.status === 422 && e.message === PREVIEW_ONLY_MESSAGE);
  }
});

test('POST /api/admin/tracks refuses each preview-only service and saves nothing', async () => {
  for (const [source, url] of Object.entries(PREVIEW_ONLY_URLS)) {
    for (const body of [
      { title: 'T', source, play_url: url },
      { title: 'T', source: 'other_link', play_url: url },
      { title: 'T', source: 'unreleased', private_url: url },
      { title: 'T', source: 'soundcloud', play_url: 'https://soundcloud.com/a/b', support_url: url },
      { title: 'T', source },
    ]) {
      const env = fakeEnv();
      const res = await createTrack({ request: post(body), env });
      assert.strictEqual(res.status, 422, `${source} ${JSON.stringify(body)}`);
      assert.strictEqual((await res.json()).error, PREVIEW_ONLY_MESSAGE);
      assert.strictEqual(env.calls.length, 0, 'no DB access');
    }
  }
});

test('PUT /api/admin/tracks/:id refuses each preview-only service', async () => {
  for (const [source, url] of Object.entries(PREVIEW_ONLY_URLS)) {
    for (const body of [{ source }, { play_url: url }, { source: 'other_link', play_url: url }]) {
      const env = fakeEnv();
      env.DB.prepare = (sql) => { env.calls.push(sql); return { bind: () => ({ first: async () => ({ id: 1, source: 'bandcamp', play_url: 'https://a.bandcamp.com/track/b' }), run: async () => ({ meta: { changes: 1 } }) }) }; };
      const res = await updateTrack({ request: put(body), env, params: { id: '1' } });
      assert.strictEqual(res.status, 422, `${source} ${JSON.stringify(body)}`);
      assert.strictEqual((await res.json()).error, PREVIEW_ONLY_MESSAGE);
      assert.ok(!env.calls.some((s) => /UPDATE/i.test(s)), 'no update');
    }
  }
});

test('POST /api/admin/tracks still accepts the kept sources', async () => {
  for (const body of [
    { title: 'T', source: 'audiomack', play_url: 'https://audiomack.com/a/song/b' },
    { title: 'T', source: 'mixcloud', play_url: 'https://www.mixcloud.com/a/b/' },
    { title: 'T', source: 'other_link', play_url: 'https://example.com/x' },
    { title: 'T', source: 'physical' },
  ]) {
    const env = fakeEnv();
    env.DB.prepare = (sql) => ({ bind: () => ({ first: async () => (sql.startsWith('SELECT') ? null : { id: 1, ...body }) }) });
    const res = await createTrack({ request: post(body), env });
    assert.strictEqual(res.status, 201, body.source);
  }
});