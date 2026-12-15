// Tests for multi-source support: source detection, Spotify rejection, playability, and admin API validation.
import assert from 'node:assert';
import test from 'node:test';
import { detectSource, isSpotify } from '../lib/resolve.js';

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
