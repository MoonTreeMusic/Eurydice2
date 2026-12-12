import { describe, it, expect } from 'vitest'
import { isPlaylistId, isTrackId, mintPlaylistId, mintTrackId } from './ulid.js'

const ULID = '[0-9A-HJKMNP-TV-Z]{26}'

describe('resource ids', () => {
  it('mints a track id that carries the track prefix', () => {
    const id = mintTrackId()
    expect(id).toMatch(new RegExp(`^t_${ULID}$`))
    expect(isTrackId(id)).toBe(true)
    expect(isPlaylistId(id)).toBe(false)
  })

  it('mints a playlist id that carries the playlist prefix', () => {
    const id = mintPlaylistId()
    expect(id).toMatch(new RegExp(`^p_${ULID}$`))
    expect(isPlaylistId(id)).toBe(true)
    expect(isTrackId(id)).toBe(false)
  })

  it('never mints the same id twice', () => {
    const ids = new Set<string>()
    for (let i = 0; i < 1000; i++) {
      ids.add(mintTrackId())
    }
    expect(ids.size).toBe(1000)
  })

  it('sorts by creation time, so an ordered list of ids is also an ordered list of tracks', () => {
    const ids = [mintTrackId(), mintTrackId(), mintTrackId()]
    expect([...ids].sort()).toEqual(ids)
  })

  it('rejects an id with the wrong prefix', () => {
    expect(isTrackId('p_01ARZ3NDEKTSV4RRFFQ69G5FAV')).toBe(false)
    expect(isPlaylistId('t_01ARZ3NDEKTSV4RRFFQ69G5FAV')).toBe(false)
  })

  it('rejects a malformed id', () => {
    expect(isTrackId('')).toBe(false)
    expect(isTrackId('t_')).toBe(false)
    expect(isTrackId('t_01ARZ3NDEKTSV4RRFFQ69G5FA')).toBe(false)
    expect(isTrackId('t_01ARZ3NDEKTSV4RRFFQ69G5FAVI')).toBe(false)
  })

  it('rejects an id containing a character Crockford base32 leaves out', () => {
    // I, L, O and U are not in the alphabet, so a real id cannot contain one.
    expect(isTrackId('t_01ARZ3NDEKTSV4RRFFQ69G5FAI')).toBe(false)
    expect(isTrackId('t_01ARZ3NDEKTSV4RRFFQ69G5FAL')).toBe(false)
  })
})
