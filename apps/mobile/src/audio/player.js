import { useCallback, useEffect, useRef, useState } from 'react'
import { useAudioPlayer as useExpoAudioPlayer, useAudioPlayerStatus } from 'expo-audio'
import { apiClient, buildShuffleQueue, nextIndex, nextRepeat, prevIndex } from '@eurydice/core'

/**
 * The phone's audio player.
 *
 * The desktop's player is an `HTMLAudioElement`, which a phone does not have.
 * This is the same shape of thing over Expo's audio module: the same state,
 * the same methods, so the two clients can be read side by side.
 *
 * The order tracks play in is the same on both, so the rules for it live in
 * the core and only the player differs.
 */
export function useAudioPlayer() {
  const player = useExpoAudioPlayer()
  const status = useAudioPlayerStatus(player)

  const [tracks, setTracks] = useState([])
  const [currentIndex, setCurrentIndex] = useState(-1)
  const [currentTrack, setCurrentTrack] = useState(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolumeState] = useState(1)
  const [error, setError] = useState(null)
  const [shuffle, setShuffle] = useState(false)
  const [repeat, setRepeat] = useState('off') // 'off' | 'all' | 'one'

  // The queue and the position in it are read from callbacks, which are not
  // re-created when they change, so they are kept here as well as in state.
  const tracksRef = useRef([])
  const indexRef = useRef(-1)
  const shuffleRef = useRef(false)
  const repeatRef = useRef('off')
  const shuffleQueueRef = useRef([])
  const shufflePositionRef = useRef(0)

  useEffect(() => {
    tracksRef.current = tracks
  }, [tracks])

  useEffect(() => {
    indexRef.current = currentIndex
  }, [currentIndex])

  useEffect(() => {
    setIsPlaying(status.playing)
    setCurrentTime(status.currentTime ?? 0)
    setDuration(status.duration ?? 0)
  }, [status.playing, status.currentTime, status.duration])

  /**
   * The index of the track that plays next, or null when the queue is over.
   *
   * @param {boolean} wrap - go round the ends, which the buttons do
   */
  const getNextIndex = useCallback((wrap = false) => {
    return nextIndex({
      length: tracksRef.current.length,
      currentIndex: indexRef.current,
      shuffle: shuffleRef.current,
      shuffleQueue: shuffleQueueRef.current,
      shufflePosition: shufflePositionRef.current,
      repeat: repeatRef.current,
      wrap,
    })
  }, [])

  const getPrevIndex = useCallback((wrap = false) => {
    return prevIndex({
      length: tracksRef.current.length,
      currentIndex: indexRef.current,
      shuffle: shuffleRef.current,
      shuffleQueue: shuffleQueueRef.current,
      shufflePosition: shufflePositionRef.current,
      wrap,
    })
  }, [])

  const play = useCallback(() => {
    player.play()
  }, [player])

  const pause = useCallback(() => {
    player.pause()
  }, [player])

  const togglePlay = useCallback(() => {
    if (status.playing) {
      player.pause()
    } else {
      player.play()
    }
  }, [player, status.playing])

  const seek = useCallback(
    (seconds) => {
      player.seekTo(seconds)
      setCurrentTime(seconds)
    },
    [player]
  )

  const setVolume = useCallback(
    (value) => {
      player.volume = value
      setVolumeState(value)
    },
    [player]
  )

  const loadAndPlayAt = useCallback(
    async (nextTracks, index) => {
      try {
        setError(null)
        tracksRef.current = nextTracks
        setTracks(nextTracks)
        indexRef.current = index
        setCurrentIndex(index)
        const track = nextTracks[index]
        setCurrentTrack(track)

        if (shuffleRef.current) {
          shuffleQueueRef.current = buildShuffleQueue(nextTracks.length, index)
          shufflePositionRef.current = 0
        }

        // A track in the library carries no address. The API signs one on
        // request, and it expires, so it is fetched each time a track starts.
        const { url } = await apiClient.getAudioUrl(track.id)
        player.replace({ uri: url })
        // Replacing the source does not start it: the player only carries on
        // if it was already playing.
        player.play()
      } catch (loadError) {
        setError(loadError.message || 'Could not play that track.')
      }
    },
    [player]
  )

  const selectTrack = useCallback(
    (index) => loadAndPlayAt(tracksRef.current, index),
    [loadAndPlayAt]
  )

  /**
   * Plays a track from a list.
   *
   * The list is passed in, because the player only knows the list it was
   * last given, and the first track tapped is not in it yet.
   */
  const playTrack = useCallback(
    (nextTracks, index) => loadAndPlayAt(nextTracks, index),
    [loadAndPlayAt]
  )

  /**
   * Plays the track the queue says comes next.
   *
   * The queue is walked in order, and the position in it moves with it, so
   * that shuffle keeps its order.
   */
  const advance = useCallback(
    (wrap) => {
      const next = getNextIndex(wrap)

      if (next === null) {
        setIsPlaying(false)
        return
      }

      if (shuffleRef.current) {
        shufflePositionRef.current = shufflePositionRef.current + 1
      }

      loadAndPlayAt(tracksRef.current, next)
    },
    [getNextIndex, loadAndPlayAt]
  )

  const skipNext = useCallback(() => {
    advance(true)
  }, [advance])

  const skipPrev = useCallback(() => {
    // A track that is more than a few seconds in restarts, which is the usual
    // rule for the back button.
    if (currentTime > 3) {
      seek(0)
      return
    }

    const previous = getPrevIndex(true)

    if (previous === null) {
      return
    }

    if (shuffleRef.current) {
      shufflePositionRef.current = Math.max(0, shufflePositionRef.current - 1)
    }

    loadAndPlayAt(tracksRef.current, previous)
  }, [currentTime, getPrevIndex, loadAndPlayAt, seek])

  /**
   * Moves to the previous track whatever the position in the track is.
   */
  const prevTrack = useCallback(() => {
    const previous = getPrevIndex(true)

    if (previous === null) {
      return
    }

    if (shuffleRef.current) {
      shufflePositionRef.current = Math.max(0, shufflePositionRef.current - 1)
    }

    loadAndPlayAt(tracksRef.current, previous)
  }, [getPrevIndex, loadAndPlayAt])

  /**
   * Plays the next track when this one ends.
   *
   * The desktop does the same, so a queue plays through without being
   * touched.
   */
  useEffect(() => {
    if (!status.didJustFinish) {
      return
    }

    if (repeatRef.current === 'one') {
      player.seekTo(0)
      player.play()
      return
    }

    advance(false)
  }, [status.didJustFinish, advance, player])

  const toggleShuffle = useCallback(() => {
    const next = !shuffleRef.current
    shuffleRef.current = next
    setShuffle(next)

    if (next && tracksRef.current.length > 0) {
      shuffleQueueRef.current = buildShuffleQueue(tracksRef.current.length, indexRef.current)
      shufflePositionRef.current = 0
    }
  }, [])

  const toggleRepeat = useCallback(() => {
    const next = nextRepeat(repeatRef.current)
    repeatRef.current = next
    setRepeat(next)
  }, [])

  const clearTracks = useCallback(() => {
    setTracks([])
    tracksRef.current = []
    setCurrentIndex(-1)
    indexRef.current = -1
    setCurrentTrack(null)
    setIsPlaying(false)
    shuffleQueueRef.current = []
    shufflePositionRef.current = 0
  }, [])

  return {
    tracks,
    currentTrack,
    currentIndex,
    isPlaying,
    currentTime,
    duration,
    volume,
    error,
    shuffle,
    repeat,
    play,
    pause,
    togglePlay,
    seek,
    setVolume,
    playTrack,
    selectTrack,
    skipNext,
    skipPrev,
    prevTrack,
    clearTracks,
    toggleShuffle,
    toggleRepeat,
  }
}
