// Tests for queue navigation logic (findNextPlayable, findPrevPlayable).
import assert from 'node:assert';
import test from 'node:test';
import { findNextPlayable, findPrevPlayable, isPlayable } from '../public/js/queue.js';

const playableTrack = (source) => ({ source, title: `Track (${source})` });
const track = (source) => playableTrack(source);

test('findNextPlayable - finds the next playable track', async (t) => {
  const queue = [
    track('bandcamp'),     // 0: playable
    track('apple_music'),  // 1: not playable
    track('soundcloud'),   // 2: playable
    track('from_my_drive'), // 3: not playable
    track('youtube'),      // 4: playable
  ];

  assert.strictEqual(findNextPlayable(queue, 0), 0, 'at a playable track, return current');
  assert.strictEqual(findNextPlayable(queue, 1), 2, 'skip non-playable to next playable');
  assert.strictEqual(findNextPlayable(queue, 2), 2, 'at a playable track, return current');
  assert.strictEqual(findNextPlayable(queue, 3), 4, 'skip non-playable to next playable');
  assert.strictEqual(findNextPlayable(queue, 4), 4, 'at last playable, return self');
  assert.strictEqual(findNextPlayable(queue, 5), -1, 'past end, return -1');
});

test('findNextPlayable - all non-playable', async (t) => {
  const queue = [
    track('apple_music'),
    track('from_my_drive'),
    track('unreleased'),
  ];
  assert.strictEqual(findNextPlayable(queue, 0), -1, 'no playable tracks found');
});

test('findNextPlayable - last track non-playable', async (t) => {
  const queue = [
    track('bandcamp'),     // 0: playable
    track('from_my_drive'), // 1: not playable
  ];
  assert.strictEqual(findNextPlayable(queue, 1), -1, 'no playable after non-playable');
});

test('findPrevPlayable - finds the previous playable track', async (t) => {
  const queue = [
    track('bandcamp'),     // 0: playable
    track('apple_music'),  // 1: not playable
    track('soundcloud'),   // 2: playable
    track('from_my_drive'), // 3: not playable
    track('youtube'),      // 4: playable
  ];

  assert.strictEqual(findPrevPlayable(queue, 4), 4, 'at a playable track, return current');
  assert.strictEqual(findPrevPlayable(queue, 3), 2, 'skip non-playable to prev playable');
  assert.strictEqual(findPrevPlayable(queue, 2), 2, 'at a playable track, return current');
  assert.strictEqual(findPrevPlayable(queue, 1), 0, 'skip non-playable to prev playable');
  assert.strictEqual(findPrevPlayable(queue, 0), 0, 'at first playable, return self');
  assert.strictEqual(findPrevPlayable(queue, -1), -1, 'before start, return -1');
});

test('findPrevPlayable - all non-playable', async (t) => {
  const queue = [
    track('apple_music'),
    track('from_my_drive'),
    track('unreleased'),
  ];
  assert.strictEqual(findPrevPlayable(queue, 2), -1, 'no playable tracks found');
});

test('findPrevPlayable - first track non-playable', async (t) => {
  const queue = [
    track('from_my_drive'), // 0: not playable
    track('youtube'),       // 1: playable
  ];
  assert.strictEqual(findPrevPlayable(queue, 0), -1, 'no playable before non-playable');
});

test('isPlayable - only bandcamp, youtube, soundcloud', async (t) => {
  assert.strictEqual(isPlayable('bandcamp'), true);
  assert.strictEqual(isPlayable('youtube'), true);
  assert.strictEqual(isPlayable('soundcloud'), true);
  assert.strictEqual(isPlayable('apple_music'), false);
  assert.strictEqual(isPlayable('deezer'), false);
  assert.strictEqual(isPlayable('tidal'), false);
  assert.strictEqual(isPlayable('qobuz'), false);
  assert.strictEqual(isPlayable('audiomack'), false);
  assert.strictEqual(isPlayable('mixcloud'), false);
  assert.strictEqual(isPlayable('beatport'), false);
  assert.strictEqual(isPlayable('other_link'), false);
  assert.strictEqual(isPlayable('from_my_drive'), false);
  assert.strictEqual(isPlayable('unreleased'), false);
  assert.strictEqual(isPlayable('physical'), false);
});
