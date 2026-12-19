import { Text, View } from 'react-native'
import { groupByAlbum } from '@eurydice/core'
import { TrackList } from './TrackList.jsx'
import { styles } from '../styles.js'

/**
 * The library as albums, each with its tracks.
 */
export function AlbumsView({ tracks, currentTrack, onPlay }) {
  const albums = groupByAlbum(tracks || [])

  if (albums.length === 0) {
    return <Text style={styles.empty}>No albums yet.</Text>
  }

  return (
    <View>
      {albums.map((album) => (
        <View key={`${album.artist} ${album.album}`} style={styles.section}>
          <Text style={styles.sectionTitle}>{album.album}</Text>
          <Text style={styles.sectionSubtitle}>{album.artist}</Text>
          <TrackList tracks={album.tracks} currentTrack={currentTrack} onPlay={onPlay} />
        </View>
      ))}
    </View>
  )
}
