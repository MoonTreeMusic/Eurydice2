import { useCallback } from 'react'
import { Pressable, Text, View } from 'react-native'
import { SeekBar } from './SeekBar.jsx'
import { VolumeControl } from './VolumeControl.jsx'
import { styles } from '../styles.js'

/**
 * The controls under the library: what is playing, where it is in the track,
 * and what can be done about it.
 */
export function PlayerBar({ player }) {
  const {
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    volume,
    shuffle,
    repeat,
    togglePlay,
    seek,
    setVolume,
    skipNext,
    skipPrev,
    toggleShuffle,
    toggleRepeat,
  } = player

  // The usual rule for the back button: a track that is more than a few
  // seconds in restarts, otherwise it goes back to the one before.
  const back = useCallback(() => {
    if (currentTime > 3) {
      seek(0)
    } else {
      skipPrev()
    }
  }, [currentTime, seek, skipPrev])

  if (!currentTrack) {
    return (
      <View style={styles.player}>
        <Text style={styles.playerBarIdle}>Nothing playing</Text>
      </View>
    )
  }

  // The media's own length is what the seek bar should measure against, but
  // it takes a moment to arrive, and the library already knows how long the
  // track is.
  const total = duration || currentTrack?.duration || 0

  return (
    <View style={styles.player}>
      <Text style={styles.playerTitle} numberOfLines={1}>
        {currentTrack.title}
      </Text>
      <Text style={styles.playerArtist} numberOfLines={1}>
        {currentTrack.artist}
      </Text>

      <SeekBar currentTime={currentTime} duration={total} onSeek={seek} />

      <View style={styles.playerControls}>
        <Pressable
          onPress={toggleShuffle}
          style={[styles.btnToggle, shuffle && styles.btnToggleActive]}
          accessibilityRole="button"
          accessibilityLabel="Shuffle"
          accessibilityState={{ selected: shuffle }}
        >
          <Text style={[styles.btnToggleLabel, shuffle && styles.btnToggleActive]}>⇄</Text>
          {shuffle && <View style={styles.btnToggleDot} />}
        </Pressable>

        <Pressable
          onPress={back}
          style={[styles.playerButton, styles.playerButtonSkip]}
          accessibilityRole="button"
          accessibilityLabel="Previous"
        >
          <Text style={styles.playerGlyph}>❮</Text>
        </Pressable>

        <Pressable
          onPress={togglePlay}
          style={[styles.playerButton, styles.playerButtonPlay]}
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? 'Pause' : 'Play'}
        >
          <Text style={styles.playerGlyphPlay}>{isPlaying ? '‖' : '▶︎'}</Text>
        </Pressable>

        <Pressable
          onPress={skipNext}
          style={[styles.playerButton, styles.playerButtonSkip]}
          accessibilityRole="button"
          accessibilityLabel="Next track"
        >
          <Text style={styles.playerGlyph}>❯</Text>
        </Pressable>

        <Pressable
          onPress={toggleRepeat}
          style={[styles.btnToggle, repeat !== 'off' && styles.btnToggleActive]}
          accessibilityRole="button"
          accessibilityLabel={`Repeat: ${repeat}`}
          accessibilityState={{ selected: repeat !== 'off' }}
        >
          <Text style={[styles.btnToggleLabel, repeat !== 'off' && styles.btnToggleActive]}>
            {repeat === 'one' ? '↻' : '↻'}
          </Text>
          {/* A dot for one song, a circle for the whole view. */}
          {repeat === 'one' && <View style={styles.btnToggleDot} />}
          {repeat === 'all' && <View style={styles.btnToggleRing} />}
        </Pressable>
      </View>

      <VolumeControl volume={volume} onVolume={setVolume} />
    </View>
  )
}
