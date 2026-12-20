import { useCallback, useState } from 'react'
import { Text, View } from 'react-native'
import { formatDuration } from '@eurydice/core'
import { styles } from '../styles.js'

/**
 * The position in the track, which can be dragged.
 *
 * While the thumb is being dragged the dragged position is shown, not the
 * live one, so the two do not fight over the same number.
 */
export function SeekBar({ currentTime, duration, onSeek }) {
  const [width, setWidth] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [dragTime, setDragTime] = useState(0)

  const displayTime = dragging ? dragTime : currentTime
  const progress = duration > 0 ? Math.min(1, Math.max(0, displayTime / duration)) : 0

  const timeFromPosition = useCallback(
    (position) => {
      if (!width || !duration) return 0
      return Math.min(duration, Math.max(0, (position / width) * duration))
    },
    [duration, width]
  )

  const scrub = useCallback(
    (event) => {
      const time = timeFromPosition(event.nativeEvent.locationX)
      setDragTime(time)
      onSeek(time)
    },
    [onSeek, timeFromPosition]
  )

  if (!duration) {
    return null
  }

  return (
    <View style={styles.seekBar}>
      <Text style={styles.time}>{formatDuration(displayTime)}</Text>

      <View
        style={styles.seekTrack}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(event) => {
          setDragging(true)
          scrub(event)
        }}
        onResponderMove={(event) => scrub(event)}
        onResponderRelease={() => setDragging(false)}
      >
        <View style={[styles.seekFill, { width: `${progress * 100}%` }]} />
        <View
          style={[
            styles.seekThumb,
            dragging && styles.seekThumbVisible,
            { left: `${progress * 100}%` },
          ]}
        />
      </View>

      <Text style={[styles.time, styles.timeLast]}>{formatDuration(duration)}</Text>
    </View>
  )
}
