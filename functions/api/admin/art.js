// GET /api/admin/art?url=<Bandcamp or YouTube artwork URL>
// Same-origin copy of a track's artwork so the admin share cards can draw and export it.
// Behind Cloudflare Access like the rest of /api/admin. See lib/art-proxy.js.
import { proxyArt } from '../../../lib/art-proxy.js';

export const onRequestGet = ({ request }) => proxyArt(request);
