import { describe, it, expect } from 'vitest'
import { groupByAlbum, groupByArtist, sortAlbumTracks } from './library'

function track(overrides = {}) {
  return {
    id: 't_1',
    title: 'So What',
    artist: 'Miles Davis',
    album: 'Kind of Blue',
    trackNumber: 1,
    ...overrides,
  }
}

describe('sortAlbumTracks', () => {
  it('orders by track number, then by title', () => {
    const sorted = sortAlbumTracks([
      track({ id: 'b', title: 'Blue in Green', trackNumber: 3 }),
      track({ id: 'a', title: 'Freddie Freeloader', trackNumber: 2 }),
      track({ id: 'c', title: 'All Blues', trackNumber: 1 }),
    ])

    expect(sorted.map((t) => t.id)).toEqual(['c', 'a', 'b'])
  })

  it('puts a track with no number last', () => {
    const sorted = sortAlbumTracks([
      track({ id: 'none', trackNumber: undefined }),
      track({ id: 'first', trackNumber: 1 }),
    ])

    expect(sorted.map((t) => t.id)).toEqual(['first', 'none'])
  })

  it('does not change the list it is given', () => {
    const tracks = [track({ id: 'b', trackNumber: 2 }), track({ id: 'a', trackNumber: 1 })]
    sortAlbumTracks(tracks)
    expect(tracks.map((t) => t.id)).toEqual(['b', 'a'])
  })
})

describe('groupByAlbum', () => {
  it('groups the tracks of one album together', () => {
    const albums = groupByAlbum([
      track({ id: 'a1' }),
      track({ id: 'a2' }),
      track({ id: 'b1', album: 'Milestones' }),
    ])

    expect(albums.map((a) => a.album)).toEqual(['Kind of Blue', 'Milestones'])
    expect(albums[0].tracks.map((t) => t.id)).toEqual(['a1', 'a2'])
  })

  it('keeps the same album by two artists apart', () => {
    const albums = groupByAlbum([
      track({ id: 'a1', artist: 'Miles Davis' }),
      track({ id: 'b1', artist: 'John Coltrane' }),
    ])

    expect(albums).toHaveLength(2)
    expect(albums.map((a) => a.artist)).toEqual(['John Coltrane', 'Miles Davis'])
  })

  it('orders the tracks of an album', () => {
    const albums = groupByAlbum([
      track({ id: 'second', trackNumber: 2 }),
      track({ id: 'first', trackNumber: 1 }),
    ])

    expect(albums[0].tracks.map((t) => t.id)).toEqual(['first', 'second'])
  })

  it('has nothing to group for an empty library', () => {
    expect(groupByAlbum([])).toEqual([])
  })
})

describe('groupByArtist', () => {
  it('gives each artist their albums', () => {
    const artists = groupByArtist([
      track({ id: 'a1' }),
      track({ id: 'a2' }),
      track({ id: 'b1', album: 'Milestones' }),
    ])

    expect(artists.map((a) => a.artist)).toEqual(['Miles Davis'])
    expect(artists[0].albums.map((a) => a.album)).toEqual(['Kind of Blue', 'Milestones'])
    expect(artists[0].albums[0].tracks.map((t) => t.id)).toEqual(['a1', 'a2'])
  })

  it('orders the artists and their albums by name', () => {
    const artists = groupByArtist([
      track({ id: 'm', artist: 'Miles Davis', album: 'Kind of Blue' }),
      track({ id: 'c', artist: 'John Coltrane', album: 'Milestones' }),
      track({ id: 'c2', artist: 'John Coltrane', album: 'Blue Train' }),
    ])

    expect(artists.map((a) => a.artist)).toEqual(['John Coltrane', 'Miles Davis'])
    expect(artists[0].albums.map((a) => a.album)).toEqual(['Blue Train', 'Milestones'])
  })

  it('has nothing to group for an empty library', () => {
    expect(groupByArtist([])).toEqual([])
  })
})
