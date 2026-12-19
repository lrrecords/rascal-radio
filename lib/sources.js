/**
 * Track source utilities: labels, playability, and validation.
 * Pure functions, no dependencies.
 */

/**
 * Display names for each source type.
 */
export const SOURCE_LABELS = {
  bandcamp: 'Bandcamp',
  youtube: 'YouTube',
  soundcloud: 'SoundCloud',
  audiomack: 'Audiomack',
  mixcloud: 'Mixcloud',
  other_link: 'Other link',
  from_my_drive: "From Brett's drive",
  unreleased: 'Unreleased',
  physical: 'Vinyl / CD / cassette',
};

/**
 * Valid source types.
 */
export const VALID_SOURCES = Object.keys(SOURCE_LABELS);

/**
 * Services that only play previews to non-subscribers. Their URLs are still
 * detected (see detectSource) so they can be refused, but never stored.
 */
export const PREVIEW_ONLY_SOURCES = ['apple_music', 'tidal', 'deezer', 'qobuz', 'beatport'];

export const PREVIEW_ONLY_MESSAGE =
  'Rascal Radio needs the full song. This service only plays previews, so please use Bandcamp, YouTube, SoundCloud, or send the file.';

export function isPreviewOnlySource(source) {
  return PREVIEW_ONLY_SOURCES.includes(source);
}

/**
 * Check if a source is playable in the continuous player.
 * Returns true only for bandcamp, youtube, and soundcloud.
 */
export function isPlayable(source) {
  return ['bandcamp', 'youtube', 'soundcloud'].includes(source);
}

/**
 * Check if a source requires a URL.
 * Returns false for no-link sources.
 */
export function requiresUrl(source) {
  return !['from_my_drive', 'unreleased', 'physical'].includes(source);
}

/**
 * Check if a source is a link source (has a play_url).
 */
export function isLinkSource(source) {
  return !['from_my_drive', 'unreleased', 'physical'].includes(source);
}

/**
 * Get the label for a source.
 */
export function getSourceLabel(source) {
  return SOURCE_LABELS[source] || source;
}
