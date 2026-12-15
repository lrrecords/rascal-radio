// GET  /api/admin/tracks → library (newest first)
// POST /api/admin/tracks → create (or return existing with the same source + embed_id)
import { json, error, readJson } from '../../../../lib/http.js';
import { trackInput } from '../../../../lib/db.js';
import { isSpotify } from '../../../../lib/resolve.js';

const FIELDS = 'id, title, artist, album, duration_s, art_url, source, play_url, embed_id, private_url, support_url, source_note, created_at';

export async function onRequestGet({ env }) {
  const { results } = await env.DB.prepare(`SELECT ${FIELDS} FROM tracks ORDER BY id DESC LIMIT 500`).all();
  return json({ tracks: results });
}

export async function onRequestPost({ request, env }) {
  const body = await readJson(request);
  if (!body) return error('Invalid JSON');
  
  // Reject Spotify links
  if (isSpotify(body.play_url) || isSpotify(body.private_url) || isSpotify(body.support_url)) {
    return error('Spotify links aren\'t used on Rascal Radio — try the artist\'s Bandcamp, YouTube, SoundCloud or another service.', 422);
  }
  
  const t = trackInput(body);
  if (!t.title || !t.source) return error('title and source are required');
  
  // Source-specific validation
  const requiresUrl = ['bandcamp', 'youtube', 'soundcloud', 'apple_music', 'deezer', 'tidal', 'qobuz', 'audiomack', 'mixcloud', 'beatport', 'other_link'].includes(t.source);
  if (requiresUrl && !t.play_url) return error('URL is required for this source type');
  if (!requiresUrl && t.play_url) return error('URL should be empty for this source type; use "Private link" if needed');
  
  // Link sources need either embed_id or we generate one from play_url
  if (requiresUrl && !t.embed_id) {
    // For sources like apple_music, deezer, etc., generate a unique embed_id from hostname + timestamp
    if (!t.play_url) return error('URL is required for link sources');
    try {
      const url = new URL(t.play_url);
      const host = url.hostname.replace(/^(www\.|music\.|listen\.|link\.)/, '').replace(/\.com.*/, '');
      t.embed_id = `${host}-${Date.now()}`;
    } catch {
      t.embed_id = `link-${Date.now()}`;
    }
  }
  
  // For playable sources (bandcamp, youtube, soundcloud) or existing tracks with embed_id, check for dupes
  if (t.embed_id) {
    const existing = await env.DB.prepare(`SELECT ${FIELDS} FROM tracks WHERE source = ?1 AND embed_id = ?2`).bind(t.source, t.embed_id).first();
    if (existing) return json({ track: existing, existing: true });
  }
  
  const track = await env.DB.prepare(
    `INSERT INTO tracks (title, artist, album, duration_s, art_url, source, play_url, embed_id, private_url, support_url, source_note)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11) RETURNING ${FIELDS}`,
  ).bind(t.title, t.artist, t.album, t.duration_s, t.art_url, t.source, t.play_url, t.embed_id, t.private_url, t.support_url, t.source_note).first();
  return json({ track }, 201);
}
