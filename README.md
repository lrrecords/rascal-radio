# Rascal Radio

Self-hosted playlist pages for **Rascal Radio** by Little Rascal Records — a replacement for Indiecrates crates.

- Static HTML/CSS/vanilla JS on **Cloudflare Pages** (no framework, no build step)
- API in **Pages Functions** (`/functions`), data in **Cloudflare D1** (`rascal_radio`)
- `/admin` locked by **Cloudflare Access** (free tier) — no login code in the app
- Bandcamp tracks play from Bandcamp's own streaming links (looked up on demand, never proxied or stored), falling back to the official Bandcamp embed; YouTube tracks play in the YouTube IFrame player.

## What's where

| Path | What it is |
|---|---|
| `/` | Published shows, newest first |
| `/s/:slug` | Public crate page: cover collage, title, air date, Blast Radio + podcast buttons, track list, Play / Shuffle / Share, sticky player |
| `/embed/:slug?size=compact` | 152px-tall iframe player (`?size=full` = tracklist + player, ~480px) |
| `/admin` | Create/edit shows, paste links, drag to reorder, segment notes, publish |
| `/admin/import` | Paste a public Indiecrates crate URL → draft show in the same order |
| `POST /api/resolve` | `{url}` → `{title, artist, album, duration_s, art_url, source, embed_id, play_url}` |
| `GET /api/shows`, `GET /api/shows/:slug` | Public read API (published shows only) |
| `/api/admin/*` | CRUD for shows, tracks, show_tracks + crate import (behind Access) |
| `GET /api/admin/art?url=` | Same-origin copy of a Bandcamp/YouTube cover image for the share cards (behind Access) |

```
public/            static site (Pages output dir)
functions/         Pages Functions (API + /s and /embed page handlers)
lib/               shared server code (resolver, D1 queries, Access check)
migrations/        D1 schema
scripts/           test-api.mjs, seed-test.mjs
test/              offline parser tests + embed-test.html
```

## How the player works

- Press play on any track (or Play / Shuffle) and the show plays straight through until the listener pauses. One play/pause button, a progress bar, and Next/Previous control every track; phones also get lock-screen controls.
- **Bandcamp tracks** play in the page's own audio player from Bandcamp's streaming link (the same link Bandcamp's own pages use, as Indiecrates does). `GET /api/stream/:trackId` looks the link up on the track's Bandcamp page and **redirects** the browser to it; the audio never passes through this app. Links expire, so they're cached at the edge for an hour, not stored. This isn't an official Bandcamp feature: if Bandcamp refuses, that track falls back to the official Bandcamp embedded player (press play in it, then Next).
- **YouTube tracks** play in the YouTube IFrame player, which reports when a video ends. YouTube requires the player to be at least 200x200px, so it shows as a small floating video above the bar. The **compact** embed (152px tall) is too small for that, so YouTube tracks there show a "watch on YouTube" link.
- **SoundCloud tracks** play in SoundCloud's official widget iframe. The widget is loaded on-demand only when a show has SoundCloud tracks. Like Bandcamp, the continuous player controls play/pause/next through the widget's own API, and skips to the next playable track if one can't be loaded.
- If the browser blocks a track from starting by itself (some phones after a long pause), the player says "Press play to keep listening".
- Album links resolve to **one track** of the album (track 1, or the track whose title matches a hint; the import sends the Indiecrates row title as that hint).
- Track lengths: Bandcamp gives them; YouTube lengths come from YouTube's player data, and `/admin` fills any still missing in the browser.
- **Non-playable tracks** (Audiomack, Mixcloud, unreleased, etc.) show in the running order but are skipped during continuous play — the player goes straight from the previous playable track to the next.

## Track sources

Every track has a **source** (the platform it's on). Rascal Radio only lists tracks people can hear in full. Some sources play in the continuous player; others are reference links or metadata.

### Playable in the continuous player

| Source | Icon | Behavior |
|--------|------|----------|
| **Bandcamp** | 🎼 | Stream from Bandcamp's URL; fall back to embedded player if stream isn't available |
| **YouTube** | ▶ | Play in YouTube IFrame player; link on small embeds (player needs ≥200x200px) |
| **SoundCloud** | ☁ | Play in SoundCloud's widget iframe; skip if track is removed or region-blocked |

### Link sources (reference links, skip during play)

| Source | Icon | Behavior |
|--------|------|----------|
| **Audiomack** | 🎵 | Shows a "Listen on Audiomack ↗" link |
| **Mixcloud** | 🎙 | Shows a "Listen on Mixcloud ↗" link |
| **Other link** | 🔗 | Generic link (e.g., artist's website); shows as "Listen ↗" |

### No-link sources (metadata only, skip during play)

| Source | Behavior |
|--------|----------|
| **From Brett's drive** | Label shown; optional private link (Google Drive, Dropbox, etc.) visible only in admin, never on public pages |
| **Unreleased** | Label shown; optional note (e.g. "Coming March 15") visible on public pages |
| **Vinyl / CD / cassette** | Label shown; optional note (e.g. "Test press", "Side B") visible on public pages |

### Refused: previews only

Apple Music, Tidal, Deezer, Qobuz and Beatport only play previews to people without a subscription, so Rascal Radio doesn't accept them. Their links are still recognised, then refused (like Spotify) in the URL field, private link, support link and the source dropdown, both in the admin form and by the server API:

> Rascal Radio needs the full song. This service only plays previews, so please use Bandcamp, YouTube, SoundCloud, or send the file.

Use the artist's Bandcamp, YouTube or SoundCloud link instead, or add the track as **From Brett's drive** / **Unreleased** / **Vinyl / CD / cassette**. The refusal list lives in `lib/sources.js` (`PREVIEW_ONLY_SOURCES`).

### Admin form

- **URL field**: Paste any supported link. The admin form auto-detects the source by hostname.
- **Source dropdown**: Change the auto-detected source, or manually set a no-link source.
- **Private link field**: For Google Drive, Dropbox, WeTransfer links, or SoundCloud secret links — only you see these on `/admin`, never on public pages.
- **Support link** (optional): A "Support the artist ↗" link that appears on public pages (also auto-rejects Spotify and the preview-only services above).
- **Note** (optional): For no-link sources, a public note like "Test press" or "Shared by the band, out March 15".

**Spotify and the preview-only services are never accepted** — in the URL field, private field, or support link. The error message directs users to the artist's Bandcamp, YouTube, SoundCloud or another service.

### How to verify

**Local development:**

```bash
npm run dev
```

```bash
npm run seed:test
```

Then in `/admin?show=1`, **Edit track 1** and try:
1. **URL auto-detection**: Paste `https://soundcloud.com/artist/track` → source changes to SoundCloud
2. **Spotify rejection**: Paste `https://open.spotify.com/track/123` → error message (a link from Apple Music, Tidal, Deezer, Qobuz or Beatport gives the "Rascal Radio needs the full song…" error)
3. **Private link**: Paste `https://drive.google.com/file/d/abc/view` → moved to Private link field, source set to "Unreleased"
4. **SoundCloud secret link**: Paste `https://soundcloud.com/artist/track/s-XyZ123abc` (a path with `s-` prefix) → error suggesting full URL
5. **No-link source**: Change source to "From Brett's drive" → URL field hidden, Private link field shown
6. **Player skip logic**: Create a show: Bandcamp → SoundCloud → Unreleased → YouTube. Play from track 3 (Unreleased) → jumps to YouTube. Track 3 appears in the list but not in the player.

**Published show (browser):**

After publishing a multi-source show:
1. Open `/s/show-slug` and scroll the tracklist — sources show as small source badges (🎼, ☁, etc.). Skipped tracks show their label (e.g., "Unreleased"). Links show as "Listen on X ↗".
2. Press Play on a playable track → plays. Next button skips non-playable tracks automatically.
3. Press Play on a non-playable track (e.g., "Unreleased") → jumps to the next playable track (e.g., YouTube).
4. Open page source (Ctrl+U) and search for `private_url` → finds nothing (private links never appear publicly).


## Local development

Needs Node 18+.

```bash
npm install
```

```bash
cp .dev.vars.example .dev.vars
```

`.dev.vars` sets `DEV_ONLY_SKIP_ACCESS_CHECK=1`, which skips the Access check **only for requests to localhost/127.0.0.1**. It's gitignored, and nothing in production uses it.

```bash
npx wrangler d1 migrations apply rascal_radio --local
```

```bash
npm run dev
```

The app runs on http://127.0.0.1:8788. In a second terminal:

```bash
npm test
```

```bash
npm run test:api
```

```bash
npm run seed:test
```

- `npm test`: offline tests (Bandcamp, YouTube and Indiecrates parsers, share cards).
- `npm run test:api`: resolves a Bandcamp album URL, a Bandcamp track URL and YouTube URLs live, then runs a show/tracks CRUD round-trip.
- `npm run seed:test`: creates a published 5-track show at http://127.0.0.1:8788/s/test (4 Bandcamp + 1 YouTube).

To check the embed on a plain page, serve `test/` on another port:

```bash
python3 -m http.server 8790 -d test
```

Then open http://127.0.0.1:8790/embed-test.html.

## Deploy: Cloudflare Pages + D1

1. **Create the D1 database** (once):
   ```bash
   npx wrangler login
   ```
   ```bash
   npx wrangler d1 create rascal_radio
   ```
   Copy the printed `database_id` into `wrangler.toml` (replacing the zeros) and commit it. It's an identifier, not a secret.
2. **Apply the schema to the real database:**
   ```bash
   npx wrangler d1 migrations apply rascal_radio --remote
   ```
3. **Create the Pages project:** Cloudflare dashboard → *Workers & Pages* → *Create* → at the bottom, *Continue to Pages* (the main Create flow now makes a **Worker**, which fails with "you've run a Workers-specific command in a Pages project") → *Import an existing Git repository* → pick `lrrecords/rascal-radio`.
   - Production branch: `main`
   - Framework preset: *None*. Build command: *(leave empty)*. Build output directory: `public`
   - The D1 binding (`DB`) and vars come from `wrangler.toml`, so there's nothing to add under Settings → Bindings.
4. Every push to `main` deploys to production. If the Deployments tab says the project is *disconnected from your Git account*, reconnect it under Settings → Build → Git repository (and check the Cloudflare app's repo access on GitHub), or merges won't deploy. Other branches get preview URLs (`<branch>.rascal-radio.pages.dev`).

## Lock down admin: Cloudflare Access policy

Access does the login (one-time PIN to your email, free for up to 50 users). The app also checks Access's signed token on every `/admin` and `/api/admin` request and **refuses everything until it's configured** (fail closed).

1. Cloudflare dashboard → **Zero Trust** → set up a team name if you haven't (e.g. `lrrecords` → team domain `lrrecords.cloudflareaccess.com`).
2. **Access → Applications → Add an application → Self-hosted.**
   - Application name: `Rascal Radio admin`
   - Add these public hostnames/paths (one row each):
     - `rascalradio.lrrecords.com.au` path `admin`
     - `rascalradio.lrrecords.com.au` path `api/admin`
     - `rascal-radio.pages.dev` path `admin`
     - `rascal-radio.pages.dev` path `api/admin`
     - optional, for previews: `*.rascal-radio.pages.dev` with the same two paths
   - A path of `admin` covers `/admin` and everything under it (`/admin/import`), and `api/admin` covers all admin API routes.
3. **Policy:** Action *Allow* → Include → *Emails* → your email address (add anyone else who should edit shows). Login method: *One-time PIN*.
4. Save, then open the application's **Overview** and copy the **Application Audience (AUD) Tag**.
5. In `wrangler.toml` set:
   ```toml
   ACCESS_TEAM_DOMAIN = "lrrecords.cloudflareaccess.com"   # your team domain
   ACCESS_AUD = "<the AUD tag>"
   ```
   Commit and push. Neither value is a secret.
6. Check it: open `/admin` in a private window. You should get the Access login, and after the PIN, the editor.

`/api/resolve` stays public (the admin page calls it), but it only fetches `*.bandcamp.com` and YouTube URLs.

## Custom domain: rascalradio.lrrecords.com.au

`lrrecords.com.au` DNS is already on Cloudflare, so:

1. Pages project → **Custom domains** → **Set up a custom domain** → `rascalradio.lrrecords.com.au`.
2. Cloudflare adds the `CNAME rascalradio → rascal-radio.pages.dev` record for you (proxied). Wait for the status to show *Active* (usually a few minutes; SSL is automatic).
3. Make sure the Access application includes this hostname (step 2 above).

## Embedding on the EasyFunnels page

Paste this into an EasyFunnels **Custom HTML / Code** element and change `SHOW-SLUG` to the show's slug (the part after `/s/`):

```html
<iframe src="https://rascalradio.lrrecords.com.au/embed/SHOW-SLUG?size=compact"
        width="100%" height="152" style="border:0;border-radius:12px;max-width:100%"
        loading="lazy" allow="autoplay; encrypted-media; clipboard-write"
        title="Rascal Radio playlist"></iframe>
```

For the larger player with the full tracklist, use `?size=full` and `height="480"`. Every show page also has **Share → Copy embed code**, which gives you the exact snippet.

The embed only allows framing from `lrrecords.com.au` and its subdomains (`Content-Security-Policy: frame-ancestors`). The EasyFunnels editor preview may run on another domain and show a "refused to connect" box. The live page on lrrecords.com.au is fine. If EasyFunnels serves the live page from a different domain, add that domain to the list in `functions/embed/[slug].js`.

## Share cards

After a show airs, each track in `/admin`'s running order has a **Share card** button. It downloads a square 1080×1080 PNG the artist can post, named `<artist> - <title> - Rascal Radio.png`:

- top: the logo mark (`/img/logo-mark@2x.png`) + "PLAYED ON RASCAL RADIO"
- the track's artwork, if it has any, as a square. For YouTube tracks the card uses the sharpest thumbnail the video has (1280×720 if YouTube made one, else 640×480), trims off the black bars YouTube bakes into its 4:3 thumbnails, then centre-crops to a square
- the **artist name** as the hero (bold, up to 3 lines, shrinks to fit; cut with "…" only if it still won't fit), then the track title
- bottom: show title · air date, and `rascalradio.lrrecords.com.au`

**Download all cards (zip)** (next to the running-order total) saves every card in one `.zip`. The zip is written in the browser by a few lines of plain JS (stored, not compressed: PNGs are already compressed), so there's no new dependency.

The card uses the show title and air date as currently typed in the form, so you don't have to save first. Fonts are the system fonts; nothing is loaded except the logo and the track's own `art_url`. Bandcamp's image server (`f4.bcbits.com`) doesn't send CORS headers, so a browser can't put its covers on a canvas and export it. Bandcamp and YouTube covers are therefore loaded through `GET /api/admin/art?url=…`, which fetches the image on the server and returns it from this site:

- it's under `/api/admin`, so Cloudflare Access protects it like the rest of admin
- it only fetches `https://<one-label>.bcbits.com/img/…` and `https://i.ytimg.com/vi/…` / `img.youtube.com/vi/…`, so it can't be used as an open proxy
- it only returns JPEG/PNG/GIF/WebP up to 8 MB, refuses redirects to other hosts, and is cached at the edge for a day (`lib/art-proxy.js`)

If the proxy fails, the card tries the image directly with `crossOrigin="anonymous"`. Art from any other host is loaded directly. If nothing works, or the image would taint the canvas, the card is made without artwork and the page says so. It never blocks the download.

The drawing code is `public/admin/share-card.js`: `drawCard(ctx, data, {art, logo})` only draws (no DOM or network, so it's unit tested with a stub context), and `downloadCard(data)` loads the images and saves the file.

### How to verify

1. `npm test` (includes `test/art-proxy.test.mjs` for the image proxy's allowlist and checks, and `test/share-card.test.mjs`: filename cleaning, ≤3-line wrapping, no throws with missing art / empty title / 200-character names, zip format).
2. `npm run dev`, then open http://127.0.0.1:8788/admin and open a show with tracks (e.g. after `npm run seed:test`).
3. Press **Share card** on a Bandcamp track: a PNG downloads with the cover (loaded through `/api/admin/art`; in DevTools → Network you'll see that request return the image). Press it on a track with no artwork: the no-art layout (bigger artist name, centred).
4. Press **Download all cards (zip)**: one zip with a PNG per track.

## Data model (phase 1)

- `shows(id, slug UNIQUE, title, episode_no, air_date, blast_url, podcast_url, notes, status draft|published, created_at)`
- `tracks(id, title, artist, album, duration_s, art_url, source bandcamp|youtube, play_url, embed_id, created_at)`. `embed_id` is `track=123` / `album=123/track=456` for Bandcamp, or the 11-character video id for YouTube.
- `show_tracks(show_id, track_id, position, segment_note)`

New schema changes go in a new numbered file in `migrations/`, applied with `npm run db:migrate:local` and `npm run db:migrate:remote`.

## Notes

- No personal data is stored: no accounts, emails or analytics. YouTube plays via `youtube-nocookie.com`.
- If Bandcamp ever starts blocking Cloudflare's servers from fetching its pages, `/api/resolve` will return a clear error. Add those tracks by hand through the track API, or try again later.
- Phase 2 (Spotify) and phase 3 (listener features) are out of scope here.
