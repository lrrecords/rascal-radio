// Offline unit tests for the HTML parsers: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBandcampHtml, youTubeId, splitYouTubeTitle, isoDurationToSeconds, detectSource, parseYouTubeLength, isSpotify } from '../lib/resolve.js';
import { parseCrate } from '../lib/crate.js';
import { isPlayable, requiresUrl, getSourceLabel } from '../lib/sources.js';

const albumHtml = `
<meta property="og:title" content="Onto The Afterlife, by Robot God">
<meta property="og:site_name" content="Robot God">
<meta property="og:image" content="https://f4.bcbits.com/img/a1_5.jpg">
<meta name="bc-page-properties" content="{&quot;item_type&quot;:&quot;a&quot;,&quot;item_id&quot;:555,&quot;tralbum_page_version&quot;:0}">
<script type="application/ld+json">{"@type":"MusicAlbum","name":"Onto The Afterlife","byArtist":{"name":"Robot God"},
"track":{"itemListElement":[
 {"item":{"name":"Soldier of Love","duration":"P00H06M40S","additionalProperty":[{"name":"track_id","value":111}]}},
 {"item":{"name":"Second One","duration":"P00H03M05S","additionalProperty":[{"name":"track_id","value":222}]}}]}}</script>`;

test('Bandcamp album → first track by default', () => {
  const r = parseBandcampHtml(albumHtml, 'https://x.bandcamp.com/album/a');
  assert.equal(r.embed_id, 'album=555/track=111');
  assert.equal(r.title, 'Soldier of Love');
  assert.equal(r.album, 'Onto The Afterlife');
  assert.equal(r.artist, 'Robot God');
  assert.equal(r.duration_s, 400);
});

test('Bandcamp album with a hint → that track', () => {
  const r = parseBandcampHtml(albumHtml, 'https://x.bandcamp.com/album/a', { trackTitle: 'second one' });
  assert.equal(r.embed_id, 'album=555/track=222');
  assert.equal(r.duration_s, 185);
});

test('Bandcamp track page', () => {
  const html = `<meta name="bc-page-properties" content="{&quot;item_type&quot;:&quot;t&quot;,&quot;item_id&quot;:999}">
    <meta property="og:title" content="Driver, by MOTSUS"><meta property="og:site_name" content="MOTSUS">`;
  const r = parseBandcampHtml(html, 'https://m.bandcamp.com/track/driver');
  assert.deepEqual([r.embed_id, r.title, r.artist], ['track=999', 'Driver', 'MOTSUS']);
});

test('Bandcamp page without properties is rejected', () => {
  assert.throws(() => parseBandcampHtml('<html></html>', 'https://x.bandcamp.com/'));
});

test('YouTube ids and titles', () => {
  assert.equal(youTubeId('https://www.youtube.com/watch?v=5dBJbXo5GB4&t=10'), '5dBJbXo5GB4');
  assert.equal(youTubeId('https://youtu.be/5dBJbXo5GB4'), '5dBJbXo5GB4');
  assert.equal(youTubeId('https://www.youtube.com/shorts/5dBJbXo5GB4'), '5dBJbXo5GB4');
  assert.equal(youTubeId('https://www.youtube.com/'), null);
  assert.deepEqual(splitYouTubeTitle('Twin Serpents - Forever Witch', 'Someone'), { artist: 'Twin Serpents', title: 'Forever Witch' });
  assert.deepEqual(splitYouTubeTitle('Forever Witch', 'Twin Serpents - Topic'), { artist: 'Twin Serpents', title: 'Forever Witch' });
});

test('source detection - all platforms', () => {
  // Link sources
  assert.equal(detectSource('https://a.bandcamp.com/track/x').source, 'bandcamp');
  assert.equal(detectSource('https://music.youtube.com/watch?v=5dBJbXo5GB4').source, 'youtube');
  assert.equal(detectSource('https://youtu.be/abc').source, 'youtube');
  assert.equal(detectSource('https://soundcloud.com/artist/track').source, 'soundcloud');
  assert.equal(detectSource('https://www.soundcloud.com/artist/track').source, 'soundcloud');
  assert.equal(detectSource('https://music.apple.com/us/album/123').source, 'apple_music');
  assert.equal(detectSource('https://itunes.apple.com/us/album/123').source, 'apple_music');
  assert.equal(detectSource('https://deezer.com/track/123').source, 'deezer');
  assert.equal(detectSource('https://link.deezer.com/track/123').source, 'deezer');
  assert.equal(detectSource('https://deezer.page.link/abc').source, 'deezer');
  assert.equal(detectSource('https://tidal.com/track/123').source, 'tidal');
  assert.equal(detectSource('https://listen.tidal.com/track/123').source, 'tidal');
  assert.equal(detectSource('https://qobuz.com/track/123').source, 'qobuz');
  assert.equal(detectSource('https://open.qobuz.com/track/123').source, 'qobuz');
  assert.equal(detectSource('https://audiomack.com/artist/song').source, 'audiomack');
  assert.equal(detectSource('https://mixcloud.com/artist/mix').source, 'mixcloud');
  assert.equal(detectSource('https://beatport.com/track/123').source, 'beatport');
  assert.equal(detectSource('https://example.com/music').source, 'other_link');
  
  // SoundCloud secret link (private)
  assert.equal(detectSource('https://soundcloud.com/band/track/s-AbC12').source, 'private');
  assert.equal(detectSource('https://www.soundcloud.com/band/track/s-secret').source, 'private');
  
  // SoundCloud short link
  assert.equal(detectSource('https://on.soundcloud.com/abc').source, 'soundcloud_short');
  
  // Private services
  assert.equal(detectSource('https://drive.google.com/file/d/123').source, 'private');
  assert.equal(detectSource('https://docs.google.com/document/d/123').source, 'private');
  assert.equal(detectSource('https://dropbox.com/s/abc/file').source, 'private');
  assert.equal(detectSource('https://wetransfer.com/downloads/123').source, 'private');
  assert.equal(detectSource('https://we.tl/t-abc').source, 'private');
  assert.equal(detectSource('https://masv.io/upload').source, 'private');
  
  // Unknown hosts fall through to other_link
  assert.equal(detectSource('https://evil.example/bandcamp.com').source, 'other_link');
  assert.equal(detectSource('https://bandcamp.com.evil.example/x').source, 'other_link');
  
  // Invalid URLs should throw
  assert.throws(() => detectSource('not a url'));
});

test('Spotify detection', () => {
  // URLs
  assert.equal(isSpotify('https://open.spotify.com/track/123'), true);
  assert.equal(isSpotify('https://www.open.spotify.com/track/123'), true);
  assert.equal(isSpotify('https://play.spotify.com/track/123'), true);
  assert.equal(isSpotify('https://spotify.link/abc'), true);
  assert.equal(isSpotify('https://www.spotify.link/abc'), true);
  assert.equal(isSpotify('https://spoti.fi/abc'), true);
  
  // URIs
  assert.equal(isSpotify('spotify:track:123'), true);
  assert.equal(isSpotify('spotify:album:456'), true);
  
  // Non-Spotify
  assert.equal(isSpotify('https://bandcamp.com/track'), false);
  assert.equal(isSpotify(''), false);
  assert.equal(isSpotify(null), false);
});

test('source playability', () => {
  assert.equal(isPlayable('bandcamp'), true);
  assert.equal(isPlayable('youtube'), true);
  assert.equal(isPlayable('soundcloud'), true);
  assert.equal(isPlayable('apple_music'), false);
  assert.equal(isPlayable('from_my_drive'), false);
  assert.equal(isPlayable('unreleased'), false);
});

test('source URL requirement', () => {
  assert.equal(requiresUrl('bandcamp'), true);
  assert.equal(requiresUrl('youtube'), true);
  assert.equal(requiresUrl('soundcloud'), true);
  assert.equal(requiresUrl('apple_music'), true);
  assert.equal(requiresUrl('from_my_drive'), false);
  assert.equal(requiresUrl('unreleased'), false);
  assert.equal(requiresUrl('physical'), false);
});

test('source labels', () => {
  assert.equal(getSourceLabel('bandcamp'), 'Bandcamp');
  assert.equal(getSourceLabel('soundcloud'), 'SoundCloud');
  assert.equal(getSourceLabel('from_my_drive'), "From Brett's drive");
  assert.equal(getSourceLabel('physical'), 'Vinyl / CD / cassette');
});

test('ISO durations', () => {
  assert.equal(isoDurationToSeconds('P00H07M19S'), 439);
  assert.equal(isoDurationToSeconds('PT1H2M3S'), 3723);
  assert.equal(isoDurationToSeconds(null), null);
});

test('Indiecrates crate parsing', () => {
  const html = `<script type="application/ld+json">{"@type":"MusicPlaylist","name":"Rascal Radio - Oct 26","description":"Desc"}</script>
  <a class="track-bandcamp-link" aria-label="Buy Soldier of Love on Bandcamp" data-track-link-artist-value="Robot God" href="https://robotgodband.bandcamp.com/album/onto-the-afterlife"></a>
  <a class="track-bandcamp-link" aria-label="Buy Who Have I Been Praying To? on Bandcamp" data-track-link-artist-value="liveconformdie" href="https://liveconformdie.bandcamp.com/album/die-in-my-prime"></a>`;
  const c = parseCrate(html);
  assert.equal(c.title, 'Rascal Radio - Oct 26');
  assert.equal(c.items.length, 2);
  assert.deepEqual(c.items[1], { url: 'https://liveconformdie.bandcamp.com/album/die-in-my-prime', title: 'Who Have I Been Praying To?', artist: 'liveconformdie' });
});

test('YouTube length from player data', () => {
  assert.equal(parseYouTubeLength({ videoDetails: { lengthSeconds: '213' } }), 213);
  assert.equal(parseYouTubeLength({ videoDetails: { lengthSeconds: '0' } }), null);
  assert.equal(parseYouTubeLength({ playabilityStatus: { status: 'ERROR' } }), null);
  assert.equal(parseYouTubeLength(null), null);
  assert.equal(youTubeId('https://music.youtube.com/watch?v=5dBJbXo5GB4&si=abc'), '5dBJbXo5GB4');
});
