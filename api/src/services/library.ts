import type { Track, Playlist, PlaylistWithTracks } from '../types.js'
import { getLibrary, saveLibrary, uploadTrackFile, deleteTrackFile } from './blobStorage.js'
import { ffprobePromisified } from './ffprobe.js'
import { sanitizeFilename } from './filenames.js'
import fs from 'fs'
import path from 'path'
import os from 'os'

export async function getAllTracks(alias: string, userAccessToken: string): Promise<Track[]> {
  const library = await getLibrary(alias, userAccessToken)
  return sortTracks(library.tracks)
}

function sortTracks(tracks: Track[]): Track[] {
  return [...tracks].sort((a, b) => {
    const ac = a.artist.localeCompare(b.artist, undefined, { sensitivity: 'base' })
    if (ac !== 0) return ac
    const bc = a.album.localeCompare(b.album, undefined, { sensitivity: 'base' })
    if (bc !== 0) return bc
    const nc = (a.trackNumber || 999) - (b.trackNumber || 999)
    if (nc !== 0) return nc
    return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })
  })
}

export async function scanFolder(
  alias: string,
  userAccessToken: string,
  files: { filename: string; data: Buffer }[],
  onProgress?: (current: number, total: number) => void
): Promise<{ count: number; tracks: Track[]; errors: string[] }> {
  const library = await getLibrary(alias, userAccessToken)
  let count = 0
  const errors: string[] = []
  const tempDir = os.tmpdir()

  for (let i = 0; i < files.length; i++) {
    const { data } = files[i]
    // The filename comes from the client and is untrusted: it may contain
    // directory separators, control characters or be long enough to break the
    // path. It is sanitized before it is used in a path or written to a log.
    const filename = sanitizeFilename(files[i].filename)

    try {
      const tempFilePath = path.join(tempDir, `eurydice_${Date.now()}_${filename}`)
      fs.writeFileSync(tempFilePath, data)

      const metadata = await ffprobePromisified(tempFilePath)
      const trackId = library.nextId++

      const blobPath = await uploadTrackFile(alias, trackId, filename, data, userAccessToken)

      const track: Track = {
        id: trackId,
        path: blobPath,
        title: metadata.title || filename.replace(/\.[^/.]+$/, ''),
        artist: metadata.artist,
        album: metadata.album,
        trackNumber: metadata.trackNumber,
        duration: metadata.duration,
        scannedAt: Date.now(),
      }

      const existingIdx = library.tracks.findIndex((t) => t.path === blobPath)
      if (existingIdx >= 0) {
        library.tracks[existingIdx] = { ...library.tracks[existingIdx], ...track }
      } else {
        library.tracks.push(track)
      }

      count++

      fs.unlinkSync(tempFilePath)
    } catch (error) {
      console.error('Error processing file:', filename, error)
      // The reason is collected as well as logged. A server without ffprobe
      // failed every file, and the scan still answered "zero tracks", which
      // looked exactly like a library with no music in it.
      const message = (error as Error).message || 'Unknown error'
      if (!errors.includes(message)) {
        errors.push(message)
      }
    }

    onProgress?.(i + 1, files.length)
  }

  await saveLibrary(alias, library, userAccessToken)

  return { count, tracks: sortTracks(library.tracks), errors }
}

export async function deleteTrack(alias: string, userAccessToken: string, trackId: number): Promise<{ removed: number }> {
  const library = await getLibrary(alias, userAccessToken)
  const track = library.tracks.find((t) => t.id === trackId)

  if (!track) {
    return { removed: 0 }
  }

  try {
    await deleteTrackFile(alias, track.path, userAccessToken)
  } catch (error) {
    console.error('Error deleting track file:', error)
  }

  library.tracks = library.tracks.filter((t) => t.id !== trackId)

  for (const playlist of library.playlists || []) {
    playlist.trackIds = playlist.trackIds.filter((id) => id !== trackId)
  }

  await saveLibrary(alias, library, userAccessToken)

  return { removed: 1 }
}

export async function getSetting(alias: string, userAccessToken: string, key: string): Promise<unknown> {
  const library = await getLibrary(alias, userAccessToken)
  return library.settings[key] ?? null
}

export async function setSetting(
  alias: string,
  userAccessToken: string,
  key: string,
  value: unknown
): Promise<{ key: string; value: unknown }> {
  const library = await getLibrary(alias, userAccessToken)
  library.settings[key] = value
  await saveLibrary(alias, library, userAccessToken)
  return { key, value }
}

export async function getAllPlaylists(
  alias: string,
  userAccessToken: string
): Promise<{ id: number; name: string; trackCount: number; createdAt: number }[]> {
  const library = await getLibrary(alias, userAccessToken)
  return library.playlists.map((p) => ({
    id: p.id,
    name: p.name,
    trackCount: p.trackIds.length,
    createdAt: p.createdAt,
  }))
}

export async function getPlaylistWithTracks(
  alias: string,
  userAccessToken: string,
  playlistId: number
): Promise<PlaylistWithTracks | null> {
  const library = await getLibrary(alias, userAccessToken)
  const playlist = library.playlists.find((p) => p.id === playlistId)

  if (!playlist) {
    return null
  }

  const tracks = playlist.trackIds
    .map((tid) => library.tracks.find((t) => t.id === tid))
    .filter((t): t is Track => t !== undefined)

  return { ...playlist, tracks }
}

export async function createPlaylist(
  alias: string,
  userAccessToken: string,
  name: string
): Promise<{ id: number; name: string; trackCount: number; createdAt: number }> {
  const library = await getLibrary(alias, userAccessToken)

  const playlist: Playlist = {
    id: library.nextPlaylistId++,
    name: name.trim() || 'New Playlist',
    trackIds: [],
    createdAt: Date.now(),
  }

  library.playlists.push(playlist)
  await saveLibrary(alias, library, userAccessToken)

  return {
    id: playlist.id,
    name: playlist.name,
    trackCount: 0,
    createdAt: playlist.createdAt,
  }
}

export async function renamePlaylist(
  alias: string,
  userAccessToken: string,
  playlistId: number,
  name: string
): Promise<PlaylistWithTracks | null> {
  const library = await getLibrary(alias, userAccessToken)
  const playlist = library.playlists.find((p) => p.id === playlistId)

  if (!playlist) {
    return null
  }

  playlist.name = name.trim() || playlist.name
  await saveLibrary(alias, library, userAccessToken)

  const tracks = playlist.trackIds
    .map((tid) => library.tracks.find((t) => t.id === tid))
    .filter((t): t is Track => t !== undefined)

  return { ...playlist, tracks }
}

export async function deletePlaylist(alias: string, userAccessToken: string, playlistId: number): Promise<void> {
  const library = await getLibrary(alias, userAccessToken)
  library.playlists = library.playlists.filter((p) => p.id !== playlistId)
  await saveLibrary(alias, library, userAccessToken)
}

export async function addTrackToPlaylist(
  alias: string,
  userAccessToken: string,
  playlistId: number,
  trackId: number
): Promise<PlaylistWithTracks | null> {
  const library = await getLibrary(alias, userAccessToken)
  const playlist = library.playlists.find((p) => p.id === playlistId)

  if (!playlist) {
    return null
  }

  if (!playlist.trackIds.includes(trackId)) {
    playlist.trackIds.push(trackId)
    await saveLibrary(alias, library, userAccessToken)
  }

  const tracks = playlist.trackIds
    .map((tid) => library.tracks.find((t) => t.id === tid))
    .filter((t): t is Track => t !== undefined)

  return { ...playlist, tracks }
}

export async function removeTrackFromPlaylist(
  alias: string,
  userAccessToken: string,
  playlistId: number,
  trackId: number
): Promise<PlaylistWithTracks | null> {
  const library = await getLibrary(alias, userAccessToken)
  const playlist = library.playlists.find((p) => p.id === playlistId)

  if (!playlist) {
    return null
  }

  playlist.trackIds = playlist.trackIds.filter((id) => id !== trackId)
  await saveLibrary(alias, library, userAccessToken)

  const tracks = playlist.trackIds
    .map((tid) => library.tracks.find((t) => t.id === tid))
    .filter((t): t is Track => t !== undefined)

  return { ...playlist, tracks }
}

export async function reorderPlaylistTracks(
  alias: string,
  userAccessToken: string,
  playlistId: number,
  trackIds: number[]
): Promise<PlaylistWithTracks | null> {
  const library = await getLibrary(alias, userAccessToken)
  const playlist = library.playlists.find((p) => p.id === playlistId)

  if (!playlist) {
    return null
  }

  playlist.trackIds = trackIds
  await saveLibrary(alias, library, userAccessToken)

  const tracks = playlist.trackIds
    .map((tid) => library.tracks.find((t) => t.id === tid))
    .filter((t): t is Track => t !== undefined)

  return { ...playlist, tracks }
}

export async function getTrackById(
  alias: string,
  userAccessToken: string,
  trackId: number
): Promise<Track | null> {
  const library = await getLibrary(alias, userAccessToken)
  return library.tracks.find((t) => t.id === trackId) || null
}
