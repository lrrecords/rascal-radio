-- Add multi-source support: SoundCloud, Apple Music, Deezer, Tidal, Qobuz, Audiomack,
-- Mixcloud, Beatport, other links, and no-link sources (from drive, unreleased, physical).
-- Make play_url optional and add private_url, support_url, source_note fields.

-- SQLite: alter column to NOT NULL is not directly supported.
-- Pattern: create new table, copy, drop old, rename.

CREATE TABLE tracks_new (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT NOT NULL,
  artist     TEXT,
  album      TEXT,
  duration_s INTEGER,
  art_url    TEXT,
  source     TEXT NOT NULL CHECK (source IN ('bandcamp', 'youtube', 'soundcloud', 'apple_music', 'deezer', 'tidal', 'qobuz', 'audiomack', 'mixcloud', 'beatport', 'other_link', 'from_my_drive', 'unreleased', 'physical')),
  play_url   TEXT,                -- made optional (NULL for no-link sources)
  embed_id   TEXT,                -- made optional (NULL for no-link sources)
  private_url TEXT,               -- admin-only: for private shares, unreleased links, etc. (never in public JSON)
  support_url TEXT,               -- optional: public "Support the artist" link
  source_note TEXT,               -- optional: e.g. "Test press", "Shared by the band, out March"
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

INSERT INTO tracks_new (id, title, artist, album, duration_s, art_url, source, play_url, embed_id, created_at)
SELECT id, title, artist, album, duration_s, art_url, source, play_url, embed_id, created_at FROM tracks;

DROP TABLE tracks;
ALTER TABLE tracks_new RENAME TO tracks;

CREATE INDEX IF NOT EXISTS idx_tracks_source_embed ON tracks (source, embed_id);
