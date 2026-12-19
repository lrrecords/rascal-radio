#!/usr/bin/env node
// Create multi-source test show with Bandcamp -> SoundCloud -> Audiomack -> YouTube -> from_my_drive -> SoundCloud -> unreleased
const BASE = process.env.BASE || 'http://127.0.0.1:8788';

async function call(path, method = 'GET', body) {
  const res = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(`${method} ${path}: ${data.error || res.status}`);
  return data;
}

const items = [];

// 1. Bandcamp (playable)
console.log('Creating Bandcamp track...');
const bc = await call('/api/resolve', 'POST', { url: 'https://robotgodband.bandcamp.com/album/onto-the-afterlife', track_title: 'Soldier of Love' });
const bcTrack = (await call('/api/admin/tracks', 'POST', bc)).track;
items.push({ track_id: bcTrack.id, segment_note: 'Starting with Bandcamp' });
console.log(`✓ ${bcTrack.title} — ${bcTrack.artist} (${bcTrack.source})`);

// 2. SoundCloud (playable)
console.log('Creating SoundCloud track...');
const sc1 = (await call('/api/admin/tracks', 'POST', {
  title: 'SoundCloud Track 1',
  artist: 'Test Artist',
  source: 'soundcloud',
  play_url: 'https://soundcloud.com/test-artist/test-track-1',
})).track;
items.push({ track_id: sc1.id, segment_note: 'First SoundCloud track' });
console.log(`✓ ${sc1.title} — ${sc1.artist} (${sc1.source})`);

// 3. Audiomack (not playable - should skip)
console.log('Creating Audiomack track...');
const audiomack = (await call('/api/admin/tracks', 'POST', {
  title: 'Audiomack Track',
  artist: 'Some Artist',
  source: 'audiomack',
  play_url: 'https://audiomack.com/some-artist/song/test-track',
  support_url: 'https://www.artist.com/support',
})).track;
items.push({ track_id: audiomack.id, segment_note: 'Should skip during play' });
console.log(`✓ ${audiomack.title} — ${audiomack.artist} (${audiomack.source})`);

// 4. YouTube (playable)
console.log('Creating YouTube track...');
const yt = await call('/api/resolve', 'POST', { url: 'https://www.youtube.com/watch?v=5dBJbXo5GB4' });
const ytTrack = (await call('/api/admin/tracks', 'POST', yt)).track;
items.push({ track_id: ytTrack.id, segment_note: 'Back to playable' });
console.log(`✓ ${ytTrack.title} — ${ytTrack.artist} (${ytTrack.source})`);

// 5. From my drive (not playable)
console.log('Creating "From my drive" track...');
const drive = (await call('/api/admin/tracks', 'POST', {
  title: 'Unreleased Demo from Drive',
  artist: 'Private Artist',
  source: 'from_my_drive',
  private_url: 'https://drive.google.com/file/d/1abc123/view',
  source_note: 'Test press - do not share',
})).track;
items.push({ track_id: drive.id, segment_note: 'Private link' });
console.log(`✓ ${drive.title} — ${drive.artist} (${drive.source})`);

// 6. SoundCloud (playable)
console.log('Creating SoundCloud track 2...');
const sc2 = (await call('/api/admin/tracks', 'POST', {
  title: 'SoundCloud Track 2',
  artist: 'Test Artist',
  source: 'soundcloud',
  play_url: 'https://soundcloud.com/test-artist/test-track-2',
})).track;
items.push({ track_id: sc2.id, segment_note: 'Second SoundCloud track' });
console.log(`✓ ${sc2.title} — ${sc2.artist} (${sc2.source})`);

// 7. Unreleased (not playable)
console.log('Creating "Unreleased" track...');
const unreleased = (await call('/api/admin/tracks', 'POST', {
  title: 'Secret New Track',
  artist: 'Mystery Artist',
  source: 'unreleased',
  source_note: 'Coming March 15, 2027',
})).track;
items.push({ track_id: unreleased.id, segment_note: 'Last track' });
console.log(`✓ ${unreleased.title} — ${unreleased.artist} (${unreleased.source})`);

// Create or update multi-source test show
const { shows } = await call('/api/admin/shows');
let show = shows.find((s) => s.slug === 'multi-source-test');
const fields = {
  title: 'Multi-Source Test Show', slug: 'multi-source-test', episode_no: 999, air_date: '2026-12-15', status: 'published',
  blast_url: 'https://blast.radio', podcast_url: 'https://lrrecords.com.au/rascal-radio',
  notes: 'Test show for multi-source playback: Bandcamp → SoundCloud → Audiomack (skip) → YouTube → Drive (skip) → SoundCloud → Unreleased (skip).',
};
show = show ? (await call(`/api/admin/shows/${show.id}`, 'PUT', fields)).show : (await call('/api/admin/shows', 'POST', fields)).show;
await call(`/api/admin/shows/${show.id}/tracks`, 'PUT', { items });
console.log(`\n✅ Published multi-source test show at ${BASE}/s/${show.slug}`);
console.log('Expected playback: Bandcamp → SoundCloud → YouTube → SoundCloud (skips Audiomack, Drive link, Unreleased)');
