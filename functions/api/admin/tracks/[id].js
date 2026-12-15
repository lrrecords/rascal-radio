// GET/PUT/DELETE /api/admin/tracks/:id
import { json, error, readJson, intOrNull } from '../../../../lib/http.js';
import { trackInput } from '../../../../lib/db.js';
import { isSpotify } from '../../../../lib/resolve.js';

const FIELDS = 'id, title, artist, album, duration_s, art_url, source, play_url, embed_id, private_url, support_url, source_note, created_at';
const get = (env, id) => env.DB.prepare(`SELECT ${FIELDS} FROM tracks WHERE id = ?1`).bind(id).first();

export async function onRequestGet({ env, params }) {
  const t = await get(env, intOrNull(params.id));
  return t ? json({ track: t }) : error('Track not found', 404);
}

export async function onRequestPut({ request, env, params }) {
  const id = intOrNull(params.id);
  if (!id || !(await get(env, id))) return error('Track not found', 404);
  const body = await readJson(request);
  if (!body) return error('Invalid JSON');
  
  // Reject Spotify links
  if (isSpotify(body.play_url) || isSpotify(body.private_url) || isSpotify(body.support_url)) {
    return error('Spotify links aren\'t used on Rascal Radio — try the artist\'s Bandcamp, YouTube, SoundCloud or another service.', 422);
  }
  
  // Validate source if provided
  if ('source' in body) {
    const VALID_SOURCES = ['bandcamp', 'youtube', 'soundcloud', 'apple_music', 'deezer', 'tidal', 'qobuz', 'audiomack', 'mixcloud', 'beatport', 'other_link', 'from_my_drive', 'unreleased', 'physical'];
    if (!VALID_SOURCES.includes(body.source)) {
      return error('Unknown source', 400);
    }
  }
  
  const t = trackInput(body, { partial: true });
  
  // Don't allow nulling out required fields
  for (const k of ['title']) if (k in t && !t[k]) return error(`${k} cannot be empty`);
  
  // Validate source-specific URL requirements
  if ('source' in t || 'play_url' in t) {
    const existing = await get(env, id);
    const source = t.source || existing.source;
    const play_url = 'play_url' in t ? t.play_url : existing.play_url;
    const requiresUrl = ['bandcamp', 'youtube', 'soundcloud', 'apple_music', 'deezer', 'tidal', 'qobuz', 'audiomack', 'mixcloud', 'beatport', 'other_link'].includes(source);
    if (requiresUrl && !play_url) return error('URL is required for this source type');
    if (!requiresUrl && play_url) return error('URL should be empty for this source type; use "Private link" if needed');
  }
  
  const keys = Object.keys(t);
  if (keys.length) {
    await env.DB.prepare(`UPDATE tracks SET ${keys.map((k, i) => `${k} = ?${i + 1}`).join(', ')} WHERE id = ?${keys.length + 1}`)
      .bind(...keys.map((k) => t[k]), id).run();
  }
  return json({ track: await get(env, id) });
}

export async function onRequestDelete({ env, params }) {
  const id = intOrNull(params.id);
  const res = await env.DB.prepare('DELETE FROM tracks WHERE id = ?1').bind(id).run();
  return res.meta.changes ? json({ deleted: id }) : error('Track not found', 404);
}
