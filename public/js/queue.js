// Pure queue navigation functions for playable tracks.
// No DOM, no side effects—just find the next/previous playable track.

const PLAYABLE_SOURCES = ['bandcamp', 'youtube', 'soundcloud'];

export function isPlayable(source) {
  return PLAYABLE_SOURCES.includes(source);
}

/** Find the next playable track starting from index i. Returns the index or -1 if none. */
export function findNextPlayable(queue, i) {
  for (let j = i; j < queue.length; j++) {
    if (isPlayable(queue[j].source)) return j;
  }
  return -1;
}

/** Find the previous playable track starting from index i. Returns the index or -1 if none. */
export function findPrevPlayable(queue, i) {
  for (let j = i; j >= 0; j--) {
    if (isPlayable(queue[j].source)) return j;
  }
  return -1;
}
