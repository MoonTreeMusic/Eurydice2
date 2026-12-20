import { Text, View } from 'react-native'
import { TrackList } from './TrackList.jsx'
import { styles } from '../styles.js'

/**
 * The library as a flat list of every track.
 */
export function LibraryView({ tracks, currentTrack, onPlay }) {
  return <TrackList tracks={tracks} currentTrack={currentTrack} onPlay={onPlay} />
}
