import { describe, it, expect, vi, beforeEach } from 'vitest'

const { getLibrary, saveLibrary, uploadTrackFile, listUserBlobs, ffprobePromisified, config } = vi.hoisted(
  () => ({
    getLibrary: vi.fn(),
    saveLibrary: vi.fn(),
    uploadTrackFile: vi.fn(),
    listUserBlobs: vi.fn(),
    ffprobePromisified: vi.fn(),
    config: { storage: { quotaBytesPerUser: 1024 } },
  })
)

vi.mock('./blobStorage.js', () => ({ getLibrary, saveLibrary, uploadTrackFile, listUserBlobs }))
vi.mock('./ffprobe.js', () => ({ ffprobePromisified }))
vi.mock('../config/index.js', () => ({ config }))

import { uploadTrack, StorageQuotaExceededError } from './library.js'

const METADATA = {
  title: 'Overworld1',
  artist: 'Justin Moore',
  album: 'Magic Gem',
  trackNumber: 1,
  duration: 150.9,
}

function libraryWith(track: Record<string, unknown>) {
  return { tracks: [track], playlists: [], settings: {} }
}

const EXISTING = {
  id: 't_01ARZ3NDEKTSV4RRFFQ69G5FAV',
  path: 'tracks/t_01ARZ3NDEKTSV4RRFFQ69G5FAV/audio',
  originalFilename: 'song.mp3',
  mimeType: 'audio/mpeg',
  title: 'Old title',
  artist: 'Old artist',
  album: 'Old album',
  trackNumber: 0,
  duration: 1,
  scannedAt: 1,
}

beforeEach(() => {
  getLibrary.mockReset()
  saveLibrary.mockReset()
  uploadTrackFile.mockReset()
  listUserBlobs.mockReset()
  ffprobePromisified.mockReset()
  config.storage.quotaBytesPerUser = 1024

  getLibrary.mockResolvedValue({ tracks: [], playlists: [], settings: {} })
  saveLibrary.mockResolvedValue(undefined)
  uploadTrackFile.mockImplementation(async (_alias: string, trackId: string) => `tracks/${trackId}/audio`)
  ffprobePromisified.mockResolvedValue(METADATA)
  listUserBlobs.mockResolvedValue([])
})

describe('the storage quota', () => {
  it('refuses a file that would take the library over its quota', async () => {
    listUserBlobs.mockResolvedValue([{ name: 'tracks/other/audio', sizeBytes: 1000 }])

    await expect(
      uploadTrack('alias', 'token', 'song.mp3', 'audio/mpeg', Buffer.alloc(100))
    ).rejects.toBeInstanceOf(StorageQuotaExceededError)
  })

  it('does not store the file it refused', async () => {
    listUserBlobs.mockResolvedValue([{ name: 'tracks/other/audio', sizeBytes: 1000 }])

    await uploadTrack('alias', 'token', 'song.mp3', 'audio/mpeg', Buffer.alloc(100)).catch(() => {})

    expect(uploadTrackFile).not.toHaveBeenCalled()
    expect(saveLibrary).not.toHaveBeenCalled()
  })

  it('says how much is stored and how much is allowed', async () => {
    listUserBlobs.mockResolvedValue([{ name: 'tracks/other/audio', sizeBytes: 1000 }])

    const error = await uploadTrack('alias', 'token', 'song.mp3', 'audio/mpeg', Buffer.alloc(100)).catch(
      (e) => e
    )

    expect(error.storedBytes).toBe(1000)
    expect(error.quotaBytes).toBe(1024)
  })

  it('allows a file that fits', async () => {
    listUserBlobs.mockResolvedValue([{ name: 'tracks/other/audio', sizeBytes: 1000 }])

    const { track } = await uploadTrack('alias', 'token', 'song.mp3', 'audio/mpeg', Buffer.alloc(24))

    expect(track.title).toBe('Overworld1')
    expect(uploadTrackFile).toHaveBeenCalled()
  })

  it('does not count the blob the file replaces, because it is about to be overwritten', async () => {
    getLibrary.mockResolvedValue(libraryWith(EXISTING))
    listUserBlobs.mockResolvedValue([{ name: EXISTING.path, sizeBytes: 1000 }])

    const { track } = await uploadTrack('alias', 'token', 'song.mp3', 'audio/mpeg', Buffer.alloc(100))

    expect(track.id).toBe(EXISTING.id)
    expect(uploadTrackFile).toHaveBeenCalled()
  })

  it('has no limit when the quota is zero', async () => {
    config.storage.quotaBytesPerUser = 0
    listUserBlobs.mockResolvedValue([{ name: 'tracks/other/audio', sizeBytes: 10_000_000 }])

    const { track } = await uploadTrack('alias', 'token', 'song.mp3', 'audio/mpeg', Buffer.alloc(100))

    expect(track.title).toBe('Overworld1')
    expect(listUserBlobs).not.toHaveBeenCalled()
  })

  it('measures the quota against the blobs, which is what the account holds', async () => {
    listUserBlobs.mockResolvedValue([
      { name: 'tracks/one/audio', sizeBytes: 400 },
      { name: 'tracks/two/audio', sizeBytes: 400 },
      { name: 'library.json', sizeBytes: 100 },
    ])

    await expect(
      uploadTrack('alias', 'token', 'song.mp3', 'audio/mpeg', Buffer.alloc(200))
    ).rejects.toBeInstanceOf(StorageQuotaExceededError)
  })
})
