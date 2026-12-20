import { useCallback, useState } from 'react'
import { Text, View } from 'react-native'
import { styles } from '../styles.js'

/**
 * The volume, as a slider.
 *
 * A phone has volume buttons of its own, so this is a convenience rather
 * than the only way to turn it down.
 */
export function VolumeControl({ volume, onVolume }) {
  const [width, setWidth] = useState(0)
  const [dragging, setDragging] = useState(false)

  const setFromPosition = useCallback(
    (position) => {
      if (!width) return
      onVolume(Math.min(1, Math.max(0, position / width)))
    },
    [onVolume, width]
  )

  const progress = Math.min(1, Math.max(0, volume ?? 0))

  return (
    <View style={styles.volumeControl}>
      <Text style={styles.volumeIcon}>{progress === 0 ? '🔇' : '🔊'}</Text>

      <View
        style={styles.volumeTrack}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(event) => {
          setDragging(true)
          setFromPosition(event.nativeEvent.locationX)
        }}
        onResponderMove={(event) => setFromPosition(event.nativeEvent.locationX)}
        onResponderRelease={() => setDragging(false)}
      >
        <View style={[styles.volumeFill, { width: `${progress * 100}%` }]} />
      </View>
    </View>
  )
}
