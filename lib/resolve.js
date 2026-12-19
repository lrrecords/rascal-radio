// Resolve a pasted track link into track metadata (full for Bandcamp/YouTube, partial for other sources).
// Bandcamp: reads the public page's meta tags + JSON-LD and builds an official
// EmbeddedPlayer reference. Audio files are never extracted or proxied.

import { isPreviewOnlySource, PREVIEW_ONLY_MESSAGE } from './sources.js';

const UA = 'RascalRadio/1.0 (+https://rascalradio.lrrecords.com.au)';

export const SPOTIFY_MESSAGE = 'Spotify links aren\'t used on Rascal Radio — try the artist\'s Bandcamp, YouTube, SoundCloud or another service.';

export class ResolveError extends Error {
  constructor(message, status = 422) {
    super(message);
    this.status = status;
  }
}

/** Represents a partial resolution: not fully resolved, but we have some data for the manual form. */
export class ResolvePartial {
  constructor({ source, play_url, private_url, title, artist, duration_s, art_url, message }) {
    this.source = source;
    this.play_url = play_url;
    this.private_url = private_url;
    this.title = title;
    this.artist = artist;
    this.duration_s = duration_s;
    this.art_url = art_url;
    this.message = message; // e.g. "This is a SoundCloud short link. Paste the full address."
  }
}

/**
 * Detect the source platform from a URL.
 * Returns { source: sourceType, url: URL object, isPrivate?: boolean }
 * or throws ResolveError.
 * sourceType: 'bandcamp', 'youtube', 'soundcloud', 'audiomack', 'mixcloud', 'other_link',
 *            'private', or 'soundcloud_short' (short link that needs resolution).
 *            Preview-only services (apple_music, tidal, deezer, qobuz, beatport) are still
 *            detected so they can be refused; see PREVIEW_ONLY_SOURCES.
 * isPrivate = true means the link should go in private_url instead of play_url.
 */
export function detectSource(rawUrl) {
  let u;
  try {
    u = new URL(String(rawUrl).trim());
  } catch {
    throw new ResolveError('That is not a valid URL.', 400);
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new ResolveError('Only http(s) links are supported.', 400);
  const host = u.hostname.toLowerCase();
  const path = u.pathname.toLowerCase();

  // Bandcamp
  if (host === 'bandcamp.com' || host.endsWith('.bandcamp.com')) return { source: 'bandcamp', url: u };

  // YouTube
  if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'www.youtube-nocookie.com'].includes(host)) {
    return { source: 'youtube', url: u };
  }

  // SoundCloud
  if (host === 'soundcloud.com' || host === 'www.soundcloud.com') {
    // Check for secret link (path segment starting with 's-')
    const segments = path.split('/').filter(Boolean);
    if (segments.some(seg => seg.startsWith('s-'))) {
      return { source: 'private', url: u, isPrivate: true };
    }
    return { source: 'soundcloud', url: u };
  }

  // SoundCloud short link (needs resolution; don't store as URL)
  if (host === 'on.soundcloud.com' || host === 'ow.ly' || host === 'bit.ly') {
    // These are redirect URLs; we can't resolve them server-side per spec
    if (host === 'on.soundcloud.com') {
      return { source: 'soundcloud_short', url: u };
    }
  }

  // Apple Music
  if (host === 'music.apple.com' || host === 'itunes.apple.com' || host === 'www.itunes.apple.com') {
    return { source: 'apple_music', url: u };
  }

  // Deezer
  if (host === 'deezer.com' || host === 'www.deezer.com' || host === 'link.deezer.com' || host === 'deezer.page.link') {
    return { source: 'deezer', url: u };
  }

  // Tidal
  if (host === 'tidal.com' || host === 'www.tidal.com' || host === 'listen.tidal.com') {
    return { source: 'tidal', url: u };
  }

  // Qobuz
  if (host === 'qobuz.com' || host === 'www.qobuz.com' || host === 'open.qobuz.com') {
    return { source: 'qobuz', url: u };
  }

  // Audiomack
  if (host === 'audiomack.com' || host === 'www.audiomack.com') {
    return { source: 'audiomack', url: u };
  }

  // Mixcloud
  if (host === 'mixcloud.com' || host === 'www.mixcloud.com') {
    return { source: 'mixcloud', url: u };
  }

  // Beatport
  if (host === 'beatport.com' || host === 'www.beatport.com') {
    return { source: 'beatport', url: u };
  }

  // Private share services: Google Drive, Dropbox, WeTransfer, MASV
  if (host === 'drive.google.com' || host === 'docs.google.com' ||
      host === 'dropbox.com' || host === 'www.dropbox.com' ||
      host === 'wetransfer.com' || host === 'we.tl' ||
      host === 'masv.io' || host === 'www.masv.io') {
    return { source: 'private', url: u, isPrivate: true };
  }

  // Any other link type
  return { source: 'other_link', url: u };
}

/**
 * Check if a URL is a Spotify link (which we refuse).
 */
export function isSpotify(rawUrl) {
  if (!rawUrl) return false;
  const str = String(rawUrl).toLowerCase();
  
  // Check for Spotify URIs
  if (str.startsWith('spotify:')) return true;
  
  // Check for URLs
  try {
    const u = new URL(str);
    const host = u.hostname.toLowerCase();
    if (host === 'open.spotify.com' || host === 'www.open.spotify.com' ||
        host === 'play.spotify.com' || host === 'www.play.spotify.com' ||
        host === 'spotify.link' || host === 'www.spotify.link' ||
        host === 'spoti.fi') {
      return true;
    }
  } catch {
    // Not a URL, but might be a URI (checked above)
  }
  
  return false;
}

/** True if the URL belongs to a service that only plays previews (Apple Music, Tidal, ...). */
export function isPreviewOnly(rawUrl) {
  if (!rawUrl) return false;
  try {
    return isPreviewOnlySource(detectSource(rawUrl).source);
  } catch {
    return false;
  }
}

/**
 * The refusal message for a track payload ({source, play_url, private_url, support_url}),
 * or null if it is acceptable. Shared by every admin endpoint so the rules can't drift.
 */
export function refusalMessage({ source, play_url, private_url, support_url } = {}) {
  if (isPreviewOnlySource(source)) return PREVIEW_ONLY_MESSAGE;
  const urls = [play_url, private_url, support_url];
  if (urls.some(isSpotify)) return SPOTIFY_MESSAGE;
  if (urls.some(isPreviewOnly)) return PREVIEW_ONLY_MESSAGE;
  return null;
}

export async function resolveUrl(rawUrl, opts = {}) {
  const { source, url, isPrivate } = detectSource(rawUrl);

  if (isPreviewOnlySource(source)) throw new ResolveError(PREVIEW_ONLY_MESSAGE, 422);
  
  if (isPrivate) {
    // Private link: return partial with the URL in private_url, source=unreleased
    return new ResolvePartial({
      source: 'unreleased',
      private_url: url.href,
      message: "This is a private link. It's been placed in the \"Private link\" field. Add track details above.",
    });
  }
  
  if (source === 'soundcloud_short') {
    return new ResolvePartial({
      source: 'soundcloud',
      play_url: url.href,
      message: 'This is a SoundCloud short link. Open this link and paste the full soundcloud.com track address instead.',
    });
  }
  
  // Try to resolve fully
  if (source === 'bandcamp') return resolveBandcamp(url, opts);
  if (source === 'youtube') return resolveYouTube(url);
  
  // Try SoundCloud oEmbed for metadata (if full track URL)
  if (source === 'soundcloud') {
    try {
      const oembed = await resolveSoundCloudOEmbed(url);
      if (oembed) {
        return new ResolvePartial({
          source: 'soundcloud',
          play_url: url.href,
          title: oembed.title,
          artist: oembed.author_name,
          art_url: oembed.thumbnail_url,
          message: 'SoundCloud metadata filled in. Add or edit any missing details.',
        });
      }
    } catch (e) {
      // Fall through to partial with just the URL
      return new ResolvePartial({
        source: 'soundcloud',
        play_url: url.href,
        message: 'SoundCloud link detected. Add track details below.',
      });
    }
  }
  
  // Other link sources: return partial with source and URL
  if (['audiomack', 'mixcloud', 'other_link'].includes(source)) {
    return new ResolvePartial({
      source: source,
      play_url: url.href,
      message: `${source} link detected. Add track details below.`,
    });
  }
  
  throw new ResolveError(`Cannot resolve ${source} links automatically.`, 400);
}

// ---------- Bandcamp ----------

export function decodeEntities(s) {
  return String(s ?? '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');
}

/** Find <meta property|name="key" content="..."> regardless of attribute order. */
export function metaContent(html, key) {
  const re = /<meta\s+([^>]+?)\/?>/gi;
  let m;
  while ((m = re.exec(html))) {
    const attrs = m[1];
    const k = /(?:property|name)\s*=\s*"([^"]+)"/i.exec(attrs);
    if (k && k[1].toLowerCase() === key.toLowerCase()) {
      const c = /content\s*=\s*"([^"]*)"/i.exec(attrs);
      return c ? decodeEntities(c[1]) : null;
    }
  }
  return null;
}

/** ISO-8601 duration like P00H06M40S or PT3M10S → seconds. */
export function isoDurationToSeconds(d) {
  if (!d) return null;
  const m = /P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?/i.exec(String(d));
  if (!m) return null;
  const [, days, h, min, s] = m;
  const total = (+days || 0) * 86400 + (+h || 0) * 3600 + (+min || 0) * 60 + Math.round(+s || 0);
  return total || null;
}

function jsonLd(html) {
  const re = /<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    try {
      const data = JSON.parse(m[1]);
      if (data && (data['@type'] === 'MusicAlbum' || data['@type'] === 'MusicRecording')) return data;
    } catch { /* ignore */ }
  }
  return null;
}

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function parseBandcampHtml(html, pageUrl, opts = {}) {
  const propsRaw = metaContent(html, 'bc-page-properties');
  let props = null;
  try { props = propsRaw ? JSON.parse(propsRaw) : null; } catch { props = null; }
  if (!props || !props.item_id || !['a', 't'].includes(props.item_type)) {
    throw new ResolveError('Could not find a Bandcamp album or track on that page.');
  }
  const kind = props.item_type === 'a' ? 'album' : 'track';
  const ogTitle = metaContent(html, 'og:title') || '';
  const siteName = metaContent(html, 'og:site_name');
  const ogImage = metaContent(html, 'og:image');
  const ld = jsonLd(html);

  // og:title is "Title, by Artist"
  const byIdx = ogTitle.lastIndexOf(', by ');
  const ogName = byIdx > -1 ? ogTitle.slice(0, byIdx) : ogTitle;
  const ogArtist = byIdx > -1 ? ogTitle.slice(byIdx + 5) : null;
  const pageArtist = ld?.byArtist?.name || ogArtist || siteName || null;

  if (kind === 'track') {
    return {
      title: ld?.name || ogName,
      artist: pageArtist,
      album: ld?.inAlbum?.name || null,
      duration_s: isoDurationToSeconds(ld?.duration),
      art_url: ogImage,
      source: 'bandcamp',
      play_url: pageUrl,
      embed_id: `track=${props.item_id}`,
    };
  }

  // Album page: a playlist row is one track, so pick the hinted track
  // (e.g. the title shown on an Indiecrates row), otherwise track 1.
  const albumTitle = ld?.name || ogName;
  const items = (ld?.track?.itemListElement || []).map((e) => e.item || e).filter(Boolean);
  let pick = null;
  if (opts.trackTitle && items.length) {
    const want = norm(opts.trackTitle);
    pick = items.find((t) => norm(t.name) === want) || items.find((t) => norm(t.name).includes(want) || want.includes(norm(t.name)));
  }
  if (!pick) pick = items[0] || null;
  const trackId = pick?.additionalProperty?.find((p) => p.name === 'track_id')?.value;

  return {
    title: pick?.name || albumTitle,
    artist: pick?.byArtist?.name || pageArtist,
    album: albumTitle,
    duration_s: isoDurationToSeconds(pick?.duration),
    art_url: ogImage,
    source: 'bandcamp',
    play_url: pageUrl,
    embed_id: trackId ? `album=${props.item_id}/track=${trackId}` : `album=${props.item_id}`,
  };
}

async function resolveBandcamp(url, opts) {
  url.hash = '';
  const pageUrl = url.toString();
  let res;
  try {
    res = await fetch(pageUrl, { headers: { 'user-agent': UA, accept: 'text/html' }, redirect: 'follow' });
  } catch (e) {
    throw new ResolveError(`Could not reach Bandcamp (${e.message}).`, 502);
  }
  if (!res.ok) throw new ResolveError(`Bandcamp returned HTTP ${res.status} for that link.`, 502);
  const finalHost = new URL(res.url || pageUrl).hostname;
  if (!(finalHost === 'bandcamp.com' || finalHost.endsWith('.bandcamp.com'))) {
    throw new ResolveError('That link redirected away from Bandcamp.', 422);
  }
  const html = await res.text();
  return parseBandcampHtml(html, pageUrl, opts);
}

export function bandcampEmbedSrc(embedId, { size = 'small' } = {}) {
  return `https://bandcamp.com/EmbeddedPlayer/${embedId}/size=${size}/bgcol=0b0b0b/linkcol=fcbc4b/artwork=none/transparent=true/`;
}

// ---------- YouTube ----------

export function youTubeId(u) {
  const url = u instanceof URL ? u : new URL(u);
  const host = url.hostname.toLowerCase();
  let id = null;
  if (host === 'youtu.be') id = url.pathname.slice(1).split('/')[0];
  else if (url.searchParams.get('v')) id = url.searchParams.get('v');
  else {
    const m = /^\/(?:embed|shorts|live|v)\/([^/?#]+)/.exec(url.pathname);
    if (m) id = m[1];
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

/** "Artist - Title (Official Video)" → { artist, title } */
export function splitYouTubeTitle(raw, author) {
  const cleanAuthor = String(author || '').replace(/\s*-\s*Topic$/i, '').trim() || null;
  const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(String(raw || ''));
  if (m) return { artist: m[1].trim(), title: m[2].trim() };
  return { artist: cleanAuthor, title: String(raw || '').trim() };
}

/** Video length in seconds from YouTube's player data (oEmbed has no duration). Never throws. */
export async function fetchYouTubeLength(id) {
  try {
    const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'user-agent': UA },
      body: JSON.stringify({ videoId: id, context: { client: { clientName: 'WEB', clientVersion: '2.20240101.00.00', hl: 'en' } } }),
    });
    if (!res.ok) return null;
    return parseYouTubeLength(await res.json());
  } catch {
    return null;
  }
}

export function parseYouTubeLength(data) {
  const n = Number(data?.videoDetails?.lengthSeconds);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

async function resolveSoundCloudOEmbed(url) {
  try {
    const res = await fetch(`https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(url.href)}`);
    if (!res.ok) return null;
    const o = await res.json();
    return {
      title: o.title,
      author_name: o.author_name,
      thumbnail_url: o.thumbnail_url,
    };
  } catch {
    return null;
  }
}

async function resolveYouTube(url) {
  const id = youTubeId(url);
  if (!id) throw new ResolveError('Could not find a YouTube video id in that link.', 400);
  const watch = `https://www.youtube.com/watch?v=${id}`;
  let res;
  try {
    res = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(watch)}&format=json`, { headers: { 'user-agent': UA } });
  } catch (e) {
    throw new ResolveError(`Could not reach YouTube (${e.message}).`, 502);
  }
  if (res.status === 401 || res.status === 403) throw new ResolveError('That YouTube video does not allow embedding.', 422);
  if (!res.ok) throw new ResolveError(`YouTube oEmbed returned HTTP ${res.status} (private or removed video?).`, 422);
  const o = await res.json();
  const { artist, title } = splitYouTubeTitle(o.title, o.author_name);
  const duration_s = await fetchYouTubeLength(id);
  return {
    title,
    artist,
    album: null,
    duration_s, // from YouTube's player data; null if YouTube refused (edit it in /admin)
    art_url: o.thumbnail_url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    source: 'youtube',
    play_url: watch,
    embed_id: id,
  };
}
