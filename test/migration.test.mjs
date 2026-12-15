// Test that the migration 0002_add_sources.sql correctly preserves show_tracks during the schema swap.
// Uses node:sqlite (built-in) to create a temporary database, apply migrations, and verify data integrity.

import assert from 'node:assert';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.join(__dirname, '..', 'migrations');

// Read migration files in order
function readMigration(filename) {
  return fs.readFileSync(path.join(migrationsDir, filename), 'utf-8');
}

test('migration 0002 - show_tracks preserved after tracks table swap', async (t) => {
  // Create a temporary in-memory database
  const db = new DatabaseSync(':memory:');

  // Enable foreign keys (D1 enforces them)
  db.exec('PRAGMA foreign_keys = ON');

  try {
    // Apply migration 0001_init.sql
    const migration0001 = readMigration('0001_init.sql');
    db.exec(migration0001);

    // Verify the initial schema
    const tableCheck = db.prepare(`
      SELECT name FROM sqlite_master 
      WHERE type='table' AND name IN ('shows', 'tracks', 'show_tracks')
    `).all();
    assert.strictEqual(tableCheck.length, 3, 'All three tables should exist after 0001');

    // Insert test data
    db.prepare(`
      INSERT INTO shows (id, slug, title, status)
      VALUES (1, 'test-show', 'Test Show', 'draft')
    `).run();

    db.prepare(`
      INSERT INTO tracks (id, title, artist, source, play_url, embed_id)
      VALUES 
        (1, 'Track 1', 'Artist 1', 'bandcamp', 'https://bandcamp.com/t1', 'track=1'),
        (2, 'Track 2', 'Artist 2', 'youtube', 'https://youtube.com/t2', 'vid123')
    `).run();

    db.prepare(`
      INSERT INTO show_tracks (show_id, track_id, position, segment_note)
      VALUES 
        (1, 1, 1, 'First track'),
        (1, 2, 2, 'Second track')
    `).run();

    // Verify data was inserted correctly
    const tracksBeforeMigration = db.prepare('SELECT COUNT(*) as count FROM tracks').get();
    assert.strictEqual(tracksBeforeMigration.count, 2, 'Should have 2 tracks before migration');

    const showTracksBeforeMigration = db.prepare('SELECT COUNT(*) as count FROM show_tracks').get();
    assert.strictEqual(showTracksBeforeMigration.count, 2, 'Should have 2 show_tracks before migration');

    // Apply migration 0002_add_sources.sql
    const migration0002 = readMigration('0002_add_sources.sql');
    db.exec(migration0002);

    // Verify the new schema has the new columns
    const schema = db.prepare(`
      PRAGMA table_info(tracks)
    `).all();
    const columnNames = schema.map((col) => col.name);
    assert(columnNames.includes('private_url'), 'tracks should have private_url column');
    assert(columnNames.includes('support_url'), 'tracks should have support_url column');
    assert(columnNames.includes('source_note'), 'tracks should have source_note column');

    // Verify show_tracks data survived the migration
    const showTracksAfterMigration = db.prepare('SELECT COUNT(*) as count FROM show_tracks').get();
    assert.strictEqual(showTracksAfterMigration.count, 2, 'Should still have 2 show_tracks after migration');

    // Verify the actual show_tracks rows (convert to plain objects for comparison)
    const showTracksRows = db.prepare(`
      SELECT show_id, track_id, position, segment_note FROM show_tracks ORDER BY position
    `).all();
    assert.strictEqual(showTracksRows.length, 2, 'show_tracks should have 2 rows');
    assert.strictEqual(showTracksRows[0].show_id, 1);
    assert.strictEqual(showTracksRows[0].track_id, 1);
    assert.strictEqual(showTracksRows[0].position, 1);
    assert.strictEqual(showTracksRows[0].segment_note, 'First track');
    assert.strictEqual(showTracksRows[1].show_id, 1);
    assert.strictEqual(showTracksRows[1].track_id, 2);
    assert.strictEqual(showTracksRows[1].position, 2);
    assert.strictEqual(showTracksRows[1].segment_note, 'Second track');

    // Verify no foreign key constraint violations
    const foreignKeyCheck = db.prepare('PRAGMA foreign_key_check').all();
    assert.strictEqual(foreignKeyCheck.length, 0, 'Should have no foreign key constraint violations');

    // Verify the tracks data is intact
    const tracksAfterMigration = db.prepare('SELECT id, title, artist, source FROM tracks ORDER BY id').all();
    assert.strictEqual(tracksAfterMigration.length, 2, 'Should still have 2 tracks after migration');
    assert.strictEqual(tracksAfterMigration[0].id, 1);
    assert.strictEqual(tracksAfterMigration[0].title, 'Track 1');
    assert.strictEqual(tracksAfterMigration[0].artist, 'Artist 1');
    assert.strictEqual(tracksAfterMigration[0].source, 'bandcamp');
    assert.strictEqual(tracksAfterMigration[1].id, 2);
    assert.strictEqual(tracksAfterMigration[1].title, 'Track 2');
    assert.strictEqual(tracksAfterMigration[1].artist, 'Artist 2');
    assert.strictEqual(tracksAfterMigration[1].source, 'youtube');
  } finally {
    // Close database
    db.close();
  }
});
