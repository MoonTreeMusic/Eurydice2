import { monotonicFactory } from 'ulid'

/**
 * Resource ids.
 *
 * A ULID is a 48-bit millisecond timestamp followed by 80 bits of randomness,
 * encoded as 26 Crockford base32 characters. That makes the ids opaque,
 * sortable by creation time, and safe to render in a URL. The prefix says what
 * the id names, so a track id cannot be mistaken for a playlist id.
 *
 * Ids are minted by the API for now. They are shaped so that a client can mint
 * its own later, which is what offline support needs (DESIGN.md §6, §11 P6).
 */

const mint = monotonicFactory()

export const TRACK_ID_PREFIX = 't_'
export const PLAYLIST_ID_PREFIX = 'p_'

// Crockford base32 omits I, L, O and U.
const ULID_PATTERN = '[0-9A-HJKMNP-TV-Z]{26}'
const TRACK_ID_PATTERN = new RegExp(`^${TRACK_ID_PREFIX}${ULID_PATTERN}$`)
const PLAYLIST_ID_PATTERN = new RegExp(`^${PLAYLIST_ID_PREFIX}${ULID_PATTERN}$`)

export function mintTrackId(): string {
  return TRACK_ID_PREFIX + mint()
}

export function mintPlaylistId(): string {
  return PLAYLIST_ID_PREFIX + mint()
}

export function isTrackId(value: string): boolean {
  return TRACK_ID_PATTERN.test(value)
}

export function isPlaylistId(value: string): boolean {
  return PLAYLIST_ID_PATTERN.test(value)
}
