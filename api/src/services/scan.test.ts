import { describe, it, expect, vi, beforeEach } from 'vitest'

const { getLibrary, saveLibrary, uploadTrackFile, ffprobePromisified } = vi.hoisted(() => ({
  getLibrary: vi.fn(),
  saveLibrary: vi.fn(),
  uploadTrackFile: vi.fn(),
  ffprobePromisified: vi.fn(),
}))

vi.mock('./blobStorage.js', () => ({ getLibrary, saveLibrary, uploadTrackFile }))
vi.mock('./ffprobe.js', () => ({ ffprobePromisified }))

import { scanFolder } from './library.js'

const METADATA = {
  title: 'Overworld1',
  artist: 'Justin Moore',
  album: 'Magic Gem',
  trackNumber: 1,
  duration: 150.9,
}

function emptyLibrary() {
  return { tracks: [], playlists: [], settings: {}, nextId: 1, nextPlaylistId: 1 }
}

beforeEach(() => {
  getLibrary.mockReset()
  saveLibrary.mockReset()
  uploadTrackFile.mockReset()
  ffprobePromisified.mockReset()
  getLibrary.mockResolvedValue(emptyLibrary())
  saveLibrary.mockResolvedValue(undefined)
})

describe('scanFolder', () => {
  it('adds a track and reports no errors', async () => {
    ffprobePromisified.mockResolvedValue(METADATA)
    uploadTrackFile.mockResolvedValue('tracks/1_song.mp3')

    const result = await scanFolder('alias', 'token', [{ filename: 'song.mp3', data: Buffer.from('x') }])

    expect(result.count).toBe(1)
    expect(result.errors).toEqual([])
    expect(result.tracks).toEqual([
      expect.objectContaining({ id: 1, title: 'Overworld1', artist: 'Justin Moore', duration: 150.9 }),
    ])
  })

  it('reports why a file could not be added instead of silently dropping it', async () => {
    // A server with no ffprobe fails every file. Reporting zero tracks and no
    // reason made an empty library indistinguishable from a broken deployment.
    ffprobePromisified.mockRejectedValue(new Error('ffprobe exited with code 1'))

    const result = await scanFolder('alias', 'token', [
      { filename: 'a.mp3', data: Buffer.from('x') },
      { filename: 'b.mp3', data: Buffer.from('x') },
    ])

    expect(result.count).toBe(0)
    expect(result.tracks).toEqual([])
    expect(result.errors).toEqual(['ffprobe exited with code 1'])
  })

  it('collects each distinct reason once', async () => {
    ffprobePromisified.mockRejectedValue(new Error('ffprobe exited with code 1'))

    const result = await scanFolder('alias', 'token', [
      { filename: 'a.mp3', data: Buffer.from('x') },
      { filename: 'b.mp3', data: Buffer.from('x') },
      { filename: 'c.mp3', data: Buffer.from('x') },
    ])

    expect(result.errors).toHaveLength(1)
  })
})
