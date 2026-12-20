import { useCallback, useEffect, useRef, useState } from 'react'
import { useAudioPlayer as useExpoAudioPlayer, useAudioPlayerStatus } from 'expo-audio'
import { apiClient } from '@eurydice/core'

/**
 * The phone's audio player.
 *
 * The desktop's player is an `HTMLAudioElement`, which a phone does not have.
 * This is the same shape of thing over Expo's audio module: the same state,
 * the same methods, so the two clients can be read side by side.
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

  useEffect(() => {
    setIsPlaying(status.playing)
    setCurrentTime(status.currentTime ?? 0)
    setDuration(status.duration ?? 0)
  }, [status.playing, status.currentTime, status.duration])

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
        setTracks(nextTracks)
        setCurrentIndex(index)
        const track = nextTracks[index]
        setCurrentTrack(track)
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
    (index) => loadAndPlayAt(tracks, index),
    [loadAndPlayAt, tracks]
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

  const skipNext = useCallback(() => {
    if (currentIndex + 1 < tracks.length) {
      selectTrack(currentIndex + 1)
    }
  }, [currentIndex, selectTrack, tracks.length])

  const skipPrev = useCallback(() => {
    if (currentIndex > 0) {
      selectTrack(currentIndex - 1)
    }
  }, [currentIndex, selectTrack])

  const clearTracks = useCallback(() => {
    setTracks([])
    setCurrentIndex(-1)
    setCurrentTrack(null)
    setIsPlaying(false)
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
    play,
    pause,
    togglePlay,
    seek,
    setVolume,
    playTrack,
    selectTrack,
    skipNext,
    skipPrev,
    clearTracks,
  }
}
