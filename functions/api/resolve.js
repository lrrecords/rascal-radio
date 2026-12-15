// POST /api/resolve {url, track_title?} → track metadata (not saved).
import { json, error, readJson } from '../../lib/http.js';
import { resolveUrl, isSpotify, ResolveError, ResolvePartial } from '../../lib/resolve.js';

export async function onRequestPost({ request }) {
  const body = await readJson(request);
  if (!body || !body.url) return error('Send JSON like {"url": "https://artist.bandcamp.com/track/..."}');
  
  // Reject Spotify links
  if (isSpotify(body.url)) {
    return error('Spotify links aren\'t used on Rascal Radio — try the artist\'s Bandcamp, YouTube, SoundCloud or another service.', 422);
  }
  
  try {
    const result = await resolveUrl(body.url, { trackTitle: body.track_title });
    
    // If it's a ResolvePartial, return it with a flag so the client knows to open the manual form
    if (result instanceof ResolvePartial) {
      return json({
        partial: true,
        source: result.source,
        play_url: result.play_url,
        private_url: result.private_url,
        title: result.title,
        artist: result.artist,
        duration_s: result.duration_s,
        art_url: result.art_url,
        message: result.message,
      });
    }
    
    // Otherwise it's a fully resolved track
    return json(result);
  } catch (e) {
    if (e instanceof ResolveError) return error(e.message, e.status);
    return error(`Resolve failed: ${e.message}`, 500);
  }
}
