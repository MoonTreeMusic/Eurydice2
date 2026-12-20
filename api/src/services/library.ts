import type { Track, Playlist, PlaylistWithTracks } from '../types.js'
import {
  getLibrary,
  saveLibrary,
  uploadTrackFile,
  deleteTrackFile,
  listUserBlobs,
} from './blobStorage.js'
import { ffprobePromisified } from './ffprobe.js'
import { fileExtension, sanitizeDisplayFilename } from './filenames.js'
import { mintPlaylistId, mintTrackId } from './ulid.js'
import { config } from '../config/index.js'
import fs from 'fs'
import path from 'path'
import os from 'os'

/**
 * The user's library is full.
 *
 * Thrown before anything is written, so the storage account never holds the
 * file that would have taken it over the limit.
 */
export class StorageQuotaExceededError extends Error {
  constructor(
    readonly storedBytes: number,
    readonly quotaBytes: number
  ) {
    super(
      `The library holds ${storedBytes} bytes; the limit is ${quotaBytes}`
    )
    this.name = 'StorageQuotaExceededError'
  }
}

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

/**
 * Stores one uploaded file as a track.
 *
 * The bytes have already been checked against the size limit by the route.
 * Metadata is read with ffprobe; if that fails the track is still stored, with
 * the filename as its title, because a file the server cannot read the tags of
 * is still a file the user wants in their library.
 */
export async function uploadTrack(
  alias: string,
  userAccessToken: string,
  filename: string,
  mimeType: string,
  data: Buffer
): Promise<{ track: Track; metadataFound: boolean }> {
  const library = await getLibrary(alias, userAccessToken)

  // The filename comes from the client and is untrusted. It never reaches a
  // blob path — the path is built from the track id alone — but it is kept as
  // metadata, so control characters are stripped from it.
  const originalFilename = sanitizeDisplayFilename(filename)

  // A file uploaded again under the same name replaces the track that was
  // there, rather than appearing twice in the library.
  const existing = library.tracks.find((t) => t.originalFilename === originalFilename)
  const trackId = existing ? existing.id : mintTrackId()

  await checkStorageQuota(alias, userAccessToken, existing?.path, data.length)

  const tempFilePath = path.join(
    os.tmpdir(),
    `eurydice_${trackId}${fileExtension(originalFilename)}`
  )
  fs.writeFileSync(tempFilePath, data)

  let title = ''
  let artist = 'Unknown Artist'
  let album = 'Unknown Album'
  let trackNumber = 0
  let duration = 0
  let metadataFound = false

  try {
    const metadata = await ffprobePromisified(tempFilePath)
    title = metadata.title
    artist = metadata.artist
    album = metadata.album
    trackNumber = metadata.trackNumber
    duration = metadata.duration
    metadataFound = true
  } catch (error) {
    console.error('Could not read metadata from:', originalFilename, error)
  } finally {
    fs.unlinkSync(tempFilePath)
  }

  const blobPath = await uploadTrackFile(alias, trackId, mimeType, data, userAccessToken)

  const track: Track = {
    id: trackId,
    path: blobPath,
    originalFilename,
    mimeType,
    title: title || originalFilename.replace(/\.[^/.]+$/, '') || 'Untitled',
    artist,
    album,
    trackNumber,
    duration,
    scannedAt: Date.now(),
  }

  const existingIdx = library.tracks.findIndex((t) => t.id === trackId)
  if (existingIdx >= 0) {
    library.tracks[existingIdx] = track
  } else {
    library.tracks.push(track)
  }

  await saveLibrary(alias, library, userAccessToken)

  return { track, metadataFound }
}

/**
 * Refuses a file that would take the user's library over its quota.
 *
 * The blobs are what the storage account is holding, so they are what the
 * quota is measured against. The blob the file is about to replace is left
 * out of the total, because it is about to be overwritten rather than added
 * to.
 */
async function checkStorageQuota(
  alias: string,
  userAccessToken: string,
  replacedPath: string | undefined,
  incomingBytes: number
): Promise<void> {
  const quota = config.storage.quotaBytesPerUser

  if (quota <= 0) {
    return
  }

  const blobs = await listUserBlobs(alias, userAccessToken)

  const stored = blobs.reduce(
    (total, blob) => (blob.name === replacedPath ? total : total + blob.sizeBytes),
    0
  )

  if (stored + incomingBytes > quota) {
    throw new StorageQuotaExceededError(stored, quota)
  }
}

export async function deleteTrack(
  alias: string,
  userAccessToken: string,
  trackId: string
): Promise<{ removed: number }> {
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
): Promise<{ id: string; name: string; trackCount: number; createdAt: number }[]> {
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
  playlistId: string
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
): Promise<{ id: string; name: string; trackCount: number; createdAt: number }> {
  const library = await getLibrary(alias, userAccessToken)

  const playlist: Playlist = {
    id: mintPlaylistId(),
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
  playlistId: string,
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

export async function deletePlaylist(alias: string, userAccessToken: string, playlistId: string): Promise<void> {
  const library = await getLibrary(alias, userAccessToken)
  library.playlists = library.playlists.filter((p) => p.id !== playlistId)
  await saveLibrary(alias, library, userAccessToken)
}

export async function addTrackToPlaylist(
  alias: string,
  userAccessToken: string,
  playlistId: string,
  trackId: string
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
  playlistId: string,
  trackId: string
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
  playlistId: string,
  trackIds: string[]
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
  trackId: string
): Promise<Track | null> {
  const library = await getLibrary(alias, userAccessToken)
  return library.tracks.find((t) => t.id === trackId) || null
}
