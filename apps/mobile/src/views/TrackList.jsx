import { Pressable, Text, View } from 'react-native'
import { formatDuration } from '@eurydice/core'
import { styles } from '../styles.js'

/**
 * A list of tracks, as rows a finger can tap.
 *
 * @param {object} props
 * @param {object[]} props.tracks - the tracks to show
 * @param {object} [props.currentTrack] - the track that is playing
 * @param {(track: object) => void} props.onPlay - called with the track tapped
 * @param {boolean} [props.showAlbum] - show the album as well as the artist
 */
export function TrackList({ tracks, currentTrack, onPlay, showAlbum = false }) {
  if (!tracks || tracks.length === 0) {
    return <Text style={styles.empty}>No tracks yet.</Text>
  }

  return (
    <View>
      {tracks.map((track) => {
        const active = currentTrack?.id === track.id

        return (
          <Pressable
            key={track.id}
            onPress={() => onPlay(track)}
            style={({ pressed }) => [styles.row, (pressed || active) && styles.rowActive]}
          >
            <View style={styles.rowText}>
              <Text style={[styles.rowTitle, active && styles.rowTitleActive]}>{track.title}</Text>
              <Text style={styles.rowMeta}>
                {showAlbum ? `${track.artist} — ${track.album}` : track.artist}
              </Text>
            </View>
            <Text style={styles.rowDuration}>{formatDuration(track.duration)}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}
