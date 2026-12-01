// Same-origin copy of track artwork for the admin share cards.
//
// Bandcamp (f4.bcbits.com) and YouTube (i.ytimg.com) images don't send CORS headers, so a
// canvas that draws them can't be exported as a PNG. GET /api/admin/art?url=… fetches the
// image on the server and returns it from our own origin. It sits under /api/admin (Access),
// and only fetches artwork paths on those two image hosts, so it isn't an open proxy.

export const MAX_ART_BYTES = 8 * 1024 * 1024;
const TYPES = /^image\/(jpeg|png|gif|webp)$/;

/** The URL if it's Bandcamp or YouTube artwork we're willing to fetch, else null. */
export function allowedArtUrl(value) {
  let u;
  try { u = new URL(String(value || '')); } catch { return null; }
  if (u.protocol !== 'https:' || u.port || u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  const bandcamp = /^[a-z0-9-]+\.bcbits\.com$/.test(host) && u.pathname.startsWith('/img/');
  const youtube = (host === 'i.ytimg.com' || host === 'img.youtube.com') && u.pathname.startsWith('/vi/');
  return bandcamp || youtube ? u.toString() : null;
}

const fail = (message, status) => new Response(message, {
  status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
});

/** Handle GET /api/admin/art?url=…  (fetchImpl is injectable for tests). */
export async function proxyArt(request, fetchImpl = fetch) {
  const target = allowedArtUrl(new URL(request.url).searchParams.get('url'));
  if (!target) return fail('Only Bandcamp or YouTube artwork URLs are allowed', 400);

  let res;
  try {
    res = await fetchImpl(target, {
      redirect: 'follow',
      headers: { accept: 'image/*' },
      cf: { cacheEverything: true, cacheTtl: 86400 },
    });
  } catch {
    return fail('Could not fetch the artwork', 502);
  }
  // A redirect must not take us off the allowed hosts.
  if (res.url && !allowedArtUrl(res.url)) return fail('Artwork redirected somewhere unexpected', 502);
  if (!res.ok) return fail(`Artwork host answered ${res.status}`, res.status === 404 ? 404 : 502);

  const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!TYPES.test(type)) return fail('That URL is not an image', 502);
  if (Number(res.headers.get('content-length') || 0) > MAX_ART_BYTES) return fail('Artwork too large', 502);
  const body = await res.arrayBuffer();
  if (body.byteLength > MAX_ART_BYTES) return fail('Artwork too large', 502);

  return new Response(body, {
    status: 200,
    headers: {
      'content-type': type,
      'cache-control': 'private, max-age=86400',
      'content-security-policy': "default-src 'none'; sandbox",
      'x-content-type-options': 'nosniff',
    },
  });
}
