import { describe, it, expect, vi, beforeEach } from 'vitest'

const { getLibrary, saveLibrary, uploadTrackFile, listUserBlobs, ffprobePromisified } = vi.hoisted(() => ({
  getLibrary: vi.fn(),
  saveLibrary: vi.fn(),
  uploadTrackFile: vi.fn(),
  listUserBlobs: vi.fn(),
  ffprobePromisified: vi.fn(),
}))

vi.mock('./blobStorage.js', () => ({ getLibrary, saveLibrary, uploadTrackFile, listUserBlobs }))
vi.mock('./ffprobe.js', () => ({ ffprobePromisified }))

import { uploadTrack } from './library.js'

const METADATA = {
  title: 'Overworld1',
  artist: 'Justin Moore',
  album: 'Magic Gem',
  trackNumber: 1,
  duration: 150.9,
}

function emptyLibrary() {
  return { tracks: [], playlists: [], settings: {} }
}

beforeEach(() => {
  getLibrary.mockReset()
  saveLibrary.mockReset()
  uploadTrackFile.mockReset()
  listUserBlobs.mockReset()
  ffprobePromisified.mockReset()
  getLibrary.mockResolvedValue(emptyLibrary())
  saveLibrary.mockResolvedValue(undefined)
  listUserBlobs.mockResolvedValue([])
  uploadTrackFile.mockImplementation(async (_alias: string, trackId: string) => `tracks/${trackId}/audio`)
})

describe('uploadTrack', () => {
  it('adds a track with the metadata ffprobe read', async () => {
    ffprobePromisified.mockResolvedValue(METADATA)

    const { track, metadataFound } = await uploadTrack(
      'alias',
      'token',
      'song.mp3',
      'audio/mpeg',
      Buffer.from('x')
    )

    expect(metadataFound).toBe(true)
    expect(track).toEqual(
      expect.objectContaining({
        title: 'Overworld1',
        artist: 'Justin Moore',
        album: 'Magic Gem',
        trackNumber: 1,
        duration: 150.9,
        originalFilename: 'song.mp3',
        mimeType: 'audio/mpeg',
      })
    )
    expect(track.id).toMatch(/^t_[0-9A-HJKMNP-TV-Z]{26}$/)
  })

  it('keeps the blob path server-controlled, so the filename never reaches it', async () => {
    ffprobePromisified.mockResolvedValue(METADATA)

    const { track } = await uploadTrack(
      'alias',
      'token',
      '../../etc/passwd.mp3',
      'audio/mpeg',
      Buffer.from('x')
    )

    expect(track.path).toBe(`tracks/${track.id}/audio`)
    expect(track.path).not.toContain('passwd')
    expect(track.originalFilename).toBe('passwd.mp3')
  })

  it('stores the track even when the metadata cannot be read', async () => {
    // A file the server cannot read the tags of is still a file the user
    // wants in their library.
    ffprobePromisified.mockRejectedValue(new Error('ffprobe exited with code 1'))

    const { track, metadataFound } = await uploadTrack(
      'alias',
      'token',
      'mystery.mp3',
      'audio/mpeg',
      Buffer.from('x')
    )

    expect(metadataFound).toBe(false)
    expect(track.title).toBe('mystery')
    expect(track.artist).toBe('Unknown Artist')
    expect(track.album).toBe('Unknown Album')
  })

  it('replaces the track when the same filename is uploaded again', async () => {
    ffprobePromisified.mockResolvedValue(METADATA)
    getLibrary.mockResolvedValue({
      tracks: [
        {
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
        },
      ],
      playlists: [],
      settings: {},
    })

    const { track } = await uploadTrack('alias', 'token', 'song.mp3', 'audio/mpeg', Buffer.from('x'))

    expect(track.id).toBe('t_01ARZ3NDEKTSV4RRFFQ69G5FAV')
    expect(track.title).toBe('Overworld1')

    const saved = saveLibrary.mock.calls[0][1]
    expect(saved.tracks).toHaveLength(1)
  })

  it('passes the content type through to storage', async () => {
    ffprobePromisified.mockResolvedValue(METADATA)

    await uploadTrack('alias', 'token', 'song.flac', 'audio/flac', Buffer.from('x'))

    expect(uploadTrackFile).toHaveBeenCalledWith(
      'alias',
      expect.stringMatching(/^t_/),
      'audio/flac',
      expect.any(Buffer),
      'token'
    )
  })
})
