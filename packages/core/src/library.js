/**
 * Grouping the library for browsing.
 *
 * The desktop shows artists down the side and albums beside them; a phone
 * lists them. The grouping itself is the same either way, so it lives here
 * rather than in either client.
 */

/**
 * The tracks of one album, in the order they belong on it.
 *
 * A track with no number goes last, and tracks are then ordered by title.
 */
export function sortAlbumTracks(tracks) {
  return [...tracks].sort(
    (a, b) => (a.trackNumber || 999) - (b.trackNumber || 999) || a.title.localeCompare(b.title)
  )
}

/**
 * The library as albums: one entry per album, with its tracks.
 *
 * The same album by two artists is two albums, because they are different
 * records that happen to share a name.
 */
export function groupByAlbum(tracks) {
  const groups = new Map()

  for (const track of tracks) {
    const key = `${track.artist} ${track.album}`

    if (!groups.has(key)) {
      groups.set(key, { artist: track.artist, album: track.album, tracks: [] })
    }

    groups.get(key).tracks.push(track)
  }

  return [...groups.values()]
    .map((group) => ({ ...group, tracks: sortAlbumTracks(group.tracks) }))
    .sort((a, b) => a.artist.localeCompare(b.artist) || a.album.localeCompare(b.album))
}

/**
 * The library as artists, each with their albums and their tracks.
 */
export function groupByArtist(tracks) {
  const artists = new Map()

  for (const track of tracks) {
    if (!artists.has(track.artist)) {
      artists.set(track.artist, new Map())
    }

    const albums = artists.get(track.artist)

    if (!albums.has(track.album)) {
      albums.set(track.album, [])
    }

    albums.get(track.album).push(track)
  }

  return [...artists.entries()]
    .map(([artist, albums]) => ({
      artist,
      albums: [...albums.entries()]
        .map(([album, albumTracks]) => ({ album, tracks: sortAlbumTracks(albumTracks) }))
        .sort((a, b) => a.album.localeCompare(b.album)),
    }))
    .sort((a, b) => a.artist.localeCompare(b.artist))
}
