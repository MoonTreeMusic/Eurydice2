import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useAudioPlayer } from './useAudioPlayer'

// Mock the Audio API
class MockAudio {
  constructor() {
    this.src = ''
    this.currentTime = 0
    this.duration = NaN
    this.volume = 1
    this._listeners = {}
    this.paused = true
  }

  addEventListener(event, fn) {
    if (!this._listeners[event]) this._listeners[event] = []
    this._listeners[event].push(fn)
  }

  removeEventListener(event, fn) {
    if (this._listeners[event]) {
      this._listeners[event] = this._listeners[event].filter((f) => f !== fn)
    }
  }

  _emit(event) {
    ;(this._listeners[event] ?? []).forEach((fn) => fn())
  }

  play() {
    this.paused = false
    this._emit('play')
    return Promise.resolve()
  }

  pause() {
    this.paused = true
    this._emit('pause')
  }

  load() {
    this.currentTime = 0
  }
}

let mockAudio

beforeEach(() => {
  mockAudio = new MockAudio()
  vi.stubGlobal('Audio', vi.fn(() => mockAudio))
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useAudioPlayer', () => {
  it('starts with empty tracks and no current track', () => {
    const { result } = renderHook(() => useAudioPlayer())
    expect(result.current.tracks).toHaveLength(0)
    expect(result.current.currentTrack).toBeNull()
    expect(result.current.isPlaying).toBe(false)
  })

  it('loads tracks and starts playing first one', async () => {
    const { result } = renderHook(() => useAudioPlayer())
    const tracks = [
      { path: '/music/a.mp3', name: 'a.mp3', url: 'local-file:///music/a.mp3' },
      { path: '/music/b.mp3', name: 'b.mp3', url: 'local-file:///music/b.mp3' },
    ]
    await act(async () => {
      result.current.loadTracks(tracks)
    })
    expect(result.current.tracks).toHaveLength(2)
    expect(result.current.currentIndex).toBe(0)
    expect(result.current.currentTrack?.name).toBe('a.mp3')
  })

  it('togglePlay pauses when playing', async () => {
    const { result } = renderHook(() => useAudioPlayer())
    await act(async () => {
      result.current.loadTracks([
        { path: '/music/a.mp3', name: 'a.mp3', url: 'local-file:///music/a.mp3' },
      ])
    })
    // Now playing; toggle should pause
    await act(async () => {
      result.current.togglePlay()
    })
    expect(mockAudio.paused).toBe(true)
  })

  it('setVolume clamps between 0 and 1', async () => {
    const { result } = renderHook(() => useAudioPlayer())
    await act(async () => result.current.setVolume(2))
    expect(result.current.volume).toBe(1)
    await act(async () => result.current.setVolume(-0.5))
    expect(result.current.volume).toBe(0)
  })

  it('clearTracks resets all state', async () => {
    const { result } = renderHook(() => useAudioPlayer())
    await act(async () => {
      result.current.loadTracks([
        { path: '/music/a.mp3', name: 'a.mp3', url: 'local-file:///music/a.mp3' },
      ])
    })
    await act(async () => result.current.clearTracks())
    expect(result.current.tracks).toHaveLength(0)
    expect(result.current.currentTrack).toBeNull()
    expect(result.current.isPlaying).toBe(false)
  })

  it('selectTrack changes the current track', async () => {
    const { result } = renderHook(() => useAudioPlayer())
    await act(async () => {
      result.current.loadTracks([
        { path: '/music/a.mp3', name: 'a.mp3', url: 'local-file:///music/a.mp3' },
        { path: '/music/b.mp3', name: 'b.mp3', url: 'local-file:///music/b.mp3' },
      ])
    })
    await act(async () => result.current.selectTrack(1))
    expect(result.current.currentIndex).toBe(1)
    expect(result.current.currentTrack?.name).toBe('b.mp3')
  })

  it('skipNext advances to the following track', async () => {
    const { result } = renderHook(() => useAudioPlayer())
    await act(async () => {
      result.current.loadTracks([
        { path: '/music/a.mp3', name: 'a.mp3', url: 'local-file:///music/a.mp3' },
        { path: '/music/b.mp3', name: 'b.mp3', url: 'local-file:///music/b.mp3' },
      ])
    })
    await act(async () => result.current.skipNext())
    expect(result.current.currentIndex).toBe(1)
  })

  it('prevTrack always moves to the previous track regardless of position', async () => {
    const { result } = renderHook(() => useAudioPlayer())
    await act(async () => {
      result.current.loadTracks([
        { path: '/music/a.mp3', name: 'a.mp3', url: 'local-file:///music/a.mp3' },
        { path: '/music/b.mp3', name: 'b.mp3', url: 'local-file:///music/b.mp3' },
      ])
    })
    await act(async () => result.current.selectTrack(1))
    // Even when well past 3s into the track, prevTrack goes to the previous one.
    mockAudio.currentTime = 30
    await act(async () => result.current.prevTrack())
    expect(result.current.currentIndex).toBe(0)
  })

  it('skipPrev restarts the current track when more than 3s in (3-second rule)', async () => {
    const { result } = renderHook(() => useAudioPlayer())
    await act(async () => {
      result.current.loadTracks([
        { path: '/music/a.mp3', name: 'a.mp3', url: 'local-file:///music/a.mp3' },
        { path: '/music/b.mp3', name: 'b.mp3', url: 'local-file:///music/b.mp3' },
      ])
    })
    await act(async () => result.current.selectTrack(1))
    mockAudio.currentTime = 10
    await act(async () => result.current.skipPrev())
    expect(result.current.currentIndex).toBe(1) // stayed on same track
    expect(mockAudio.currentTime).toBe(0) // restarted
  })

  it('skipPrev goes to the previous track when within the first 3s', async () => {
    const { result } = renderHook(() => useAudioPlayer())
    await act(async () => {
      result.current.loadTracks([
        { path: '/music/a.mp3', name: 'a.mp3', url: 'local-file:///music/a.mp3' },
        { path: '/music/b.mp3', name: 'b.mp3', url: 'local-file:///music/b.mp3' },
      ])
    })
    await act(async () => result.current.selectTrack(1))
    mockAudio.currentTime = 1
    await act(async () => result.current.skipPrev())
    expect(result.current.currentIndex).toBe(0)
  })

  it('skipNext on the last track wraps to the first', async () => {
    const { result } = renderHook(() => useAudioPlayer())
    await act(async () => {
      result.current.loadTracks([
        { path: '/music/a.mp3', name: 'a.mp3', url: 'local-file:///music/a.mp3' },
        { path: '/music/b.mp3', name: 'b.mp3', url: 'local-file:///music/b.mp3' },
      ])
    })
    await act(async () => result.current.selectTrack(1)) // last track
    await act(async () => result.current.skipNext())
    expect(result.current.currentIndex).toBe(0)
  })

  it('prevTrack on the first track wraps to the last', async () => {
    const { result } = renderHook(() => useAudioPlayer())
    await act(async () => {
      result.current.loadTracks([
        { path: '/music/a.mp3', name: 'a.mp3', url: 'local-file:///music/a.mp3' },
        { path: '/music/b.mp3', name: 'b.mp3', url: 'local-file:///music/b.mp3' },
      ])
    })
    // currentIndex is 0 (first track)
    await act(async () => result.current.prevTrack())
    expect(result.current.currentIndex).toBe(1)
  })

  it('skipPrev within the first 3s on the first track wraps to the last', async () => {
    const { result } = renderHook(() => useAudioPlayer())
    await act(async () => {
      result.current.loadTracks([
        { path: '/music/a.mp3', name: 'a.mp3', url: 'local-file:///music/a.mp3' },
        { path: '/music/b.mp3', name: 'b.mp3', url: 'local-file:///music/b.mp3' },
      ])
    })
    mockAudio.currentTime = 1
    await act(async () => result.current.skipPrev())
    expect(result.current.currentIndex).toBe(1)
  })

  it('repeat-one replays the same track when it ends (does not advance or stop)', async () => {
    const { result } = renderHook(() => useAudioPlayer())
    await act(async () => {
      result.current.loadTracks([
        { path: '/music/a.mp3', name: 'a.mp3', url: 'local-file:///music/a.mp3' },
        { path: '/music/b.mp3', name: 'b.mp3', url: 'local-file:///music/b.mp3' },
      ])
    })
    // off -> all -> one
    await act(async () => result.current.toggleRepeat())
    await act(async () => result.current.toggleRepeat())
    expect(result.current.repeat).toBe('one')

    mockAudio.currentTime = 42
    await act(async () => mockAudio._emit('ended'))

    expect(result.current.currentIndex).toBe(0) // same track
    expect(mockAudio.currentTime).toBe(0) // restarted from the beginning
    expect(mockAudio.paused).toBe(false) // still playing
    expect(result.current.isPlaying).toBe(true)
  })

  it('repeat-off stops at the end of the last track', async () => {
    const { result } = renderHook(() => useAudioPlayer())
    await act(async () => {
      result.current.loadTracks([
        { path: '/music/a.mp3', name: 'a.mp3', url: 'local-file:///music/a.mp3' },
      ])
    })
    await act(async () => mockAudio._emit('ended'))
    expect(result.current.currentIndex).toBeNull()
    expect(result.current.isPlaying).toBe(false)
  })

  it('toggleRepeat cycles off → all → one → off', async () => {
    const { result } = renderHook(() => useAudioPlayer())
    expect(result.current.repeat).toBe('off')
    await act(async () => result.current.toggleRepeat())
    expect(result.current.repeat).toBe('all')
    await act(async () => result.current.toggleRepeat())
    expect(result.current.repeat).toBe('one')
    await act(async () => result.current.toggleRepeat())
    expect(result.current.repeat).toBe('off')
  })

  it('requests the audio in CORS mode', () => {
    // The audio comes from the API, a different origin from the app. Without
    // this the media request is made in same-origin mode and Chromium refuses
    // a cross-origin partial response, so the track never plays.
    renderHook(() => useAudioPlayer())
    expect(mockAudio.crossOrigin).toBe('anonymous')
  })
})
