// "Played on Rascal Radio" share cards: a 1080x1080 PNG per track, for artists to post.
//
// drawCard() only draws onto the context it is given (no DOM, no network), so it runs in
// tests against a stub context. downloadCard() is the browser part: it loads the art and
// logo, falls back to the no-art layout when the art can't be used, and saves the PNG.
// System fonts only; nothing external is loaded except the track's own art_url (Bandcamp and
// YouTube art comes via our own /api/admin/art, see lib/art-proxy.js).

export const SIZE = 1080;
export const SITE = 'rascalradio.lrrecords.com.au';
export const LOGO_URL = '/img/logo-mark@2x.png';

const PAD = 80;
const FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const C = { bg: '#0a0a0a', surface: '#1d1d1d', text: '#f2efe6', muted: '#9c978b', accent: '#fcbc4b' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** "2026-11-26" → "26 Nov 2026" (no time zones involved). Anything else is returned as given. */
export function formatShowDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean(iso));
  if (!m || +m[2] < 1 || +m[2] > 12) return clean(iso);
  return `${+m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}`;
}

/** "<artist> - <title> - Rascal Radio.png", without / \ : * ? " < > | or control characters. */
export function cardFilename({ artist, title } = {}) {
  const strip = (s) => clean(String(s ?? '').replace(/[/\\:*?"<>|\u0000-\u001f\u007f]/g, ' ')).replace(/^\.+/, '');
  const parts = [strip(artist) || 'Unknown artist', strip(title)].filter(Boolean).map((p) => p.slice(0, 100).trim());
  return `${parts.join(' - ')} - Rascal Radio.png`;
}

const font = (size, weight = 700) => `${weight} ${size}px ${FONT}`;

/** Shorten text with "…" until it fits maxWidth (ctx.font must already be set). */
export function ellipsize(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/** Word-wrap to maxWidth; words too long for one line are broken by character. */
export function wrapLines(ctx, text, maxWidth) {
  const lines = [];
  let line = '';
  for (const word of clean(text).split(' ').filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth) { line = next; continue; }
    if (line) lines.push(line);
    line = '';
    if (ctx.measureText(word).width <= maxWidth) { line = word; continue; }
    for (const ch of word) {
      if (line && ctx.measureText(line + ch).width > maxWidth) { lines.push(line); line = ''; }
      line += ch;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Largest font size (maxSize → minSize) at which text wraps into ≤ maxLines and ≤ maxHeight.
 * If even minSize is too big, the text is cut to maxLines with "…" on the last line.
 * Leaves ctx.font set to the chosen size. Returns {size, lines, lineHeight}.
 */
export function fitText(ctx, text, { maxWidth, maxLines, maxSize, minSize, maxHeight = Infinity, weight = 700, leading = 1.08 }) {
  for (let size = maxSize; size >= minSize; size -= 4) {
    ctx.font = font(size, weight);
    const lines = wrapLines(ctx, text, maxWidth);
    if (lines.length <= maxLines && lines.length * size * leading <= maxHeight) return { size, lines, lineHeight: size * leading };
  }
  ctx.font = font(minSize, weight);
  const lines = wrapLines(ctx, text, maxWidth);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = ellipsize(ctx, `${lines[maxLines - 1]}…`, maxWidth);
  }
  return { size: minSize, lines, lineHeight: minSize * leading };
}

/**
 * Draw the card. data: {artist, title, showTitle, showDate, artUrl?}.
 * assets: {art?, logo?} — already-loaded images (anything drawImage accepts). With no art
 * (or artUrl missing) the no-art layout is used. Never throws on missing/empty fields.
 */
export function drawCard(ctx, data = {}, assets = {}) {
  const artist = clean(data.artist) || 'Unknown artist';
  const title = clean(data.title);
  const show = [clean(data.showTitle), formatShowDate(data.showDate)].filter(Boolean).join(' · ');
  const art = assets.art || null;
  const W = SIZE - PAD * 2;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = C.accent;
  ctx.fillRect(0, 0, SIZE, 12);

  // Top: logo + "Played on Rascal Radio"
  let x = PAD;
  if (assets.logo) {
    ctx.drawImage(assets.logo, PAD, 64, 64, 56);
    x += 64 + 20;
  }
  ctx.fillStyle = C.accent;
  ctx.font = font(36, 800);
  ctx.fillText(ellipsize(ctx, 'PLAYED ON RASCAL RADIO', SIZE - PAD - x), x, 105);

  // Bottom: show title · date, then the site
  ctx.fillStyle = C.muted;
  ctx.font = font(32, 500);
  if (show) ctx.fillText(ellipsize(ctx, show, W), PAD, SIZE - PAD - 56);
  ctx.fillStyle = C.accent;
  ctx.font = font(32, 700);
  ctx.fillText(SITE, PAD, SIZE - PAD);

  // Middle: optional art, then the artist (the hero) and the track title
  const top = 170;
  const bottom = SIZE - PAD - 56 - 32 - 48; // keep clear of the show line
  let y = top;
  if (art) {
    const s = 380;
    ctx.fillStyle = C.surface;
    ctx.fillRect(PAD, y, s, s);
    // Centre-crop non-square art (YouTube thumbnails are 4:3 / 16:9) instead of stretching it.
    const iw = art.naturalWidth || art.width || 0;
    const ih = art.naturalHeight || art.height || 0;
    if (iw > 0 && ih > 0 && iw !== ih) {
      const side = Math.min(iw, ih);
      ctx.drawImage(art, (iw - side) / 2, (ih - side) / 2, side, side, PAD, y, s, s);
    } else {
      ctx.drawImage(art, PAD, y, s, s);
    }
    y += s + 48;
  }
  const titleFit = title
    ? fitText(ctx, title, { maxWidth: W, maxLines: 2, maxSize: art ? 44 : 56, minSize: art ? 32 : 40, weight: 500, leading: 1.2 })
    : null;
  const titleH = titleFit ? titleFit.lines.length * titleFit.lineHeight + 20 : 0;
  const a = fitText(ctx, artist, {
    maxWidth: W, maxLines: 3, maxSize: art ? 96 : 140, minSize: art ? 40 : 56, maxHeight: bottom - y - titleH,
  });
  const blockH = a.lines.length * a.lineHeight + titleH;
  if (!art) y = Math.max(top, top + (bottom - top - blockH) / 2); // centre when there's room

  ctx.fillStyle = C.text;
  ctx.font = font(a.size, 700);
  a.lines.forEach((line, i) => ctx.fillText(line, PAD, y + a.size + i * a.lineHeight));
  y += a.lines.length * a.lineHeight + 20;

  if (titleFit) {
    ctx.fillStyle = C.muted;
    ctx.font = font(titleFit.size, 500);
    titleFit.lines.forEach((line, i) => ctx.fillText(line, PAD, y + titleFit.size + i * titleFit.lineHeight));
  }
  return { artist: a, title: titleFit, withArt: !!art };
}

// ---------------- browser only below ----------------

function loadImage(src, { cors = false, timeout = 10000 } = {}) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    if (cors) img.crossOrigin = 'anonymous';
    const t = setTimeout(() => resolve(null), timeout);
    img.onload = () => { clearTimeout(t); resolve(img); };
    img.onerror = () => { clearTimeout(t); resolve(null); };
    img.src = src;
  });
}

export const ART_PROXY = '/api/admin/art';

/** True for Bandcamp/YouTube artwork, which /api/admin/art will fetch for us (mirrors lib/art-proxy.js). */
export function isProxyableArt(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    return u.protocol === 'https:' && !u.port && !u.username && !u.password && (
      (/^[a-z0-9-]+\.bcbits\.com$/.test(host) && u.pathname.startsWith('/img/'))
      || ((host === 'i.ytimg.com' || host === 'img.youtube.com') && u.pathname.startsWith('/vi/')));
  } catch { return false; }
}

/**
 * Where to try loading the art from, in order. Bandcamp/YouTube art goes through our own
 * /api/admin/art first (same origin, so the canvas stays exportable), then direct with CORS.
 * Other hosts: direct with CORS, then once more with a cache-busting param in case the
 * browser cached a non-CORS copy (the admin list shows the same image).
 */
export function artSources(url) {
  if (!url || !/^https?:\/\//i.test(url)) return [];
  const direct = [url, `${url}${url.includes('?') ? '&' : '?'}rrcard=1`];
  return isProxyableArt(url) ? [`${ART_PROXY}?url=${encodeURIComponent(url)}`, url] : direct;
}

// ---------------- YouTube thumbnails ----------------
// YouTube's 4:3 thumbnails (hq/sd) are a 16:9 frame with black bars baked in, and the
// 1280x720 maxres one (no bars) only exists for some videos. So: try maxres first, then
// sd/hq with the bars trimmed off by looking at the pixels.

/** The 11-character video id from an i.ytimg.com / img.youtube.com thumbnail URL, else null. */
export function youTubeThumbId(url) {
  try {
    const u = new URL(url);
    if (!['i.ytimg.com', 'img.youtube.com'].includes(u.hostname.toLowerCase())) return null;
    const m = /^\/vi(?:_webp)?\/([A-Za-z0-9_-]{11})\//.exec(u.pathname);
    return m ? m[1] : null;
  } catch { return null; }
}

/** Thumbnail URLs to try for a YouTube art_url, best first (the stored URL last, as a fallback). */
export function youTubeThumbCandidates(url) {
  const id = youTubeThumbId(url);
  if (!id) return [url];
  const sizes = ['maxresdefault', 'sddefault', 'hqdefault'].map((s) => `https://i.ytimg.com/vi/${id}/${s}.jpg`);
  return [...new Set([...sizes, url])];
}

/**
 * Bounding box of the picture inside black letterbox/pillarbox bars, from RGBA pixel data.
 * A row/column only counts as bar if nearly every pixel in it is near-black (dark artwork
 * has lighter specks, so it isn't eaten). Never trims more than maxFrac from any side.
 */
export function letterboxBox(data, w, h, { threshold = 28, tolerance = 0.02, maxFrac = 0.2 } = {}) {
  const dark = (i) => data[i] <= threshold && data[i + 1] <= threshold && data[i + 2] <= threshold;
  const rowIsBar = (y) => {
    let lit = 0;
    for (let x = 0; x < w; x++) if (!dark((y * w + x) * 4) && ++lit > w * tolerance) return false;
    return true;
  };
  const colIsBar = (x, y0, y1) => {
    let lit = 0;
    for (let y = y0; y < y1; y++) if (!dark((y * w + x) * 4) && ++lit > (y1 - y0) * tolerance) return false;
    return true;
  };
  const maxY = Math.floor(h * maxFrac);
  const maxX = Math.floor(w * maxFrac);
  let top = 0; while (top < maxY && rowIsBar(top)) top++;
  let bottom = h; while (h - bottom < maxY && bottom - 1 > top && rowIsBar(bottom - 1)) bottom--;
  let left = 0; while (left < maxX && colIsBar(left, top, bottom)) left++;
  let right = w; while (w - right < maxX && right - 1 > left && colIsBar(right - 1, top, bottom)) right--;
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** Copy of img with black bars cut off (a canvas), or img itself if there are none. */
function trimLetterbox(img) {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const cx = c.getContext('2d', { willReadFrequently: true });
  cx.drawImage(img, 0, 0);
  const box = letterboxBox(cx.getImageData(0, 0, w, h).data, w, h); // throws if tainted: caller falls back
  if (box.w === w && box.h === h) return img;
  const out = document.createElement('canvas');
  out.width = box.w;
  out.height = box.h;
  out.getContext('2d').drawImage(c, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
  return out;
}

async function loadFirst(urls, minWidth = 0) {
  for (const u of urls) {
    for (const src of artSources(u)) {
      const img = await loadImage(src, { cors: true });
      if (img && img.naturalWidth >= minWidth) return img;
    }
  }
  return null;
}

async function loadArt(url) {
  if (!youTubeThumbId(url)) return loadFirst(artSources(url).length ? [url] : []);
  // YouTube answers a missing maxres with a 120x90 placeholder, so skip anything that small.
  const img = await loadFirst(youTubeThumbCandidates(url), 200);
  if (!img) return null;
  try { return trimLetterbox(img); } catch { return img; }
}

function toBlob(canvas) {
  // Throws SecurityError synchronously on a tainted canvas (some browsers reject instead).
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png'));
}

/** Render one card to a PNG Blob. Falls back to the no-art layout if the art fails or taints the canvas. */
export async function renderCardBlob(data) {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  const [art, logo] = await Promise.all([loadArt(data.artUrl), loadImage(LOGO_URL)]);
  if (art) {
    try {
      drawCard(ctx, data, { art, logo });
      return { blob: await toBlob(canvas), withArt: true };
    } catch { /* tainted or broken image: redraw without it */ }
  }
  drawCard(ctx, data, { logo });
  return { blob: await toBlob(canvas), withArt: false };
}

export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** Render and save "<artist> - <title> - Rascal Radio.png". */
export async function downloadCard(data) {
  const { blob, withArt } = await renderCardBlob(data);
  saveBlob(blob, cardFilename(data));
  return { withArt };
}

// ---------------- zip (store only, no dependency) ----------------

let CRC_TABLE;
export function crc32(bytes) {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Make names unique inside one zip: "a.png", "a (2).png", … */
export function uniqueNames(names) {
  const seen = new Map();
  return names.map((n) => {
    const key = n.toLowerCase();
    const count = (seen.get(key) || 0) + 1;
    seen.set(key, count);
    return count === 1 ? n : n.replace(/(\.[^.]*)?$/, (ext) => ` (${count})${ext || ''}`);
  });
}

/** files: [{name, data: Uint8Array}] → Uint8Array of an uncompressed .zip (PNGs are already compressed). */
export function buildZip(files, date = new Date()) {
  const enc = new TextEncoder();
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const dosDate = ((Math.max(date.getFullYear(), 1980) - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);       // version needed
    local.setUint16(6, 0x0800, true);   // UTF-8 names
    local.setUint16(8, 0, true);        // stored
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, f.data.length, true);
    local.setUint32(22, f.data.length, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint16(8, 0x0800, true);
    central.setUint16(10, 0, true);
    central.setUint16(12, dosTime, true);
    central.setUint16(14, dosDate, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, f.data.length, true);
    central.setUint32(24, f.data.length, true);
    central.setUint16(28, name.length, true);
    central.setUint32(42, offset, true);
    locals.push(new Uint8Array(local.buffer), name, f.data);
    centrals.push(new Uint8Array(central.buffer), name);
    offset += 30 + name.length + f.data.length;
  }
  const cdSize = centrals.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const parts = [...locals, ...centrals, new Uint8Array(end.buffer)];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let p = 0;
  for (const part of parts) { out.set(part, p); p += part.length; }
  return out;
}

/** Render every card and save them as one zip. onProgress(done, total) is optional. */
export async function downloadAllCards(items, zipName, onProgress) {
  const names = uniqueNames(items.map(cardFilename));
  const files = [];
  for (let i = 0; i < items.length; i++) {
    const { blob } = await renderCardBlob(items[i]);
    files.push({ name: names[i], data: new Uint8Array(await blob.arrayBuffer()) });
    onProgress?.(i + 1, items.length);
  }
  saveBlob(new Blob([buildZip(files)], { type: 'application/zip' }), zipName);
}
