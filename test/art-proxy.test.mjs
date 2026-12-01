// /api/admin/art (share-card artwork proxy): node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { allowedArtUrl, proxyArt, MAX_ART_BYTES } from '../lib/art-proxy.js';
import { artSources, isProxyableArt } from '../public/admin/share-card.js';

const BC = 'https://f4.bcbits.com/img/a2401373487_10.jpg';
const YT = 'https://i.ytimg.com/vi/5dBJbXo5GB4/hqdefault.jpg';
const req = (url) => new Request(`https://rascalradio.lrrecords.com.au/api/admin/art?url=${encodeURIComponent(url)}`);
const img = (bytes = 10, headers = {}, extra = {}) => {
  const r = new Response(new Uint8Array(bytes), { status: 200, headers: { 'content-type': 'image/jpeg', ...headers } });
  Object.defineProperty(r, 'url', { value: extra.url ?? '' });
  return r;
};

test('allowlist: Bandcamp and YouTube artwork only', () => {
  for (const ok of [BC, 'https://f1.bcbits.com/img/0012345_16.jpg', YT, 'https://img.youtube.com/vi/abc/0.jpg']) {
    assert.ok(allowedArtUrl(ok), ok);
    assert.ok(isProxyableArt(ok), `client agrees: ${ok}`);
  }
  for (const bad of [
    'http://f4.bcbits.com/img/a.jpg',            // not https
    'https://f4.bcbits.com/stream/abc',          // audio, not art
    'https://f4.bcbits.com:8443/img/a.jpg',      // port
    'https://user:pw@f4.bcbits.com/img/a.jpg',   // credentials
    'https://bcbits.com.evil.com/img/a.jpg',
    'https://evil.com/?x=f4.bcbits.com/img/a.jpg',
    'https://a.b.bcbits.com/img/a.jpg',          // only one label before bcbits.com
    'https://i.ytimg.com/other/a.jpg',
    'https://127.0.0.1/img/a.jpg', 'file:///etc/passwd', '', null, 'not a url',
  ]) {
    assert.equal(allowedArtUrl(bad), null, String(bad));
    assert.equal(isProxyableArt(bad), false, `client agrees: ${bad}`);
  }
});

test('proxy refuses other URLs without fetching', async () => {
  let called = false;
  const res = await proxyArt(req('https://example.com/a.jpg'), async () => { called = true; });
  assert.equal(res.status, 400);
  assert.equal(called, false);
});

test('proxy returns the image from our origin with safe headers', async () => {
  let fetched;
  const res = await proxyArt(req(BC), async (url, init) => { fetched = { url, init }; return img(1234); });
  assert.equal(fetched.url, BC);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/jpeg');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal((await res.arrayBuffer()).byteLength, 1234);
});

test('proxy rejects non-images, oversize files, upstream errors and off-host redirects', async () => {
  assert.equal((await proxyArt(req(BC), async () => img(10, { 'content-type': 'text/html' }))).status, 502);
  assert.equal((await proxyArt(req(BC), async () => img(10, { 'content-type': 'image/svg+xml' }))).status, 502);
  assert.equal((await proxyArt(req(BC), async () => img(10, { 'content-length': String(MAX_ART_BYTES + 1) }))).status, 502);
  assert.equal((await proxyArt(req(BC), async () => img(MAX_ART_BYTES + 1))).status, 502);
  assert.equal((await proxyArt(req(BC), async () => new Response('', { status: 404 }))).status, 404);
  assert.equal((await proxyArt(req(BC), async () => { throw new Error('down'); })).status, 502);
  assert.equal((await proxyArt(req(BC), async () => img(10, {}, { url: 'https://evil.com/a.jpg' }))).status, 502);
  assert.equal((await proxyArt(req(YT), async () => img(10, {}, { url: 'https://i.ytimg.com/vi/x/hq.jpg' }))).status, 200);
});

test('share card tries the proxy first for Bandcamp/YouTube, direct for anything else', () => {
  assert.deepEqual(artSources(BC), [`/api/admin/art?url=${encodeURIComponent(BC)}`, BC]);
  assert.deepEqual(artSources(YT), [`/api/admin/art?url=${encodeURIComponent(YT)}`, YT]);
  assert.deepEqual(artSources('https://other.example/a.jpg'), ['https://other.example/a.jpg', 'https://other.example/a.jpg?rrcard=1']);
  assert.deepEqual(artSources(''), []);
  assert.deepEqual(artSources(null), []);
});
