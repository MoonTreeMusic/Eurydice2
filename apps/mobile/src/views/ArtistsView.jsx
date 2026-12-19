import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { groupByArtist } from '@eurydice/core'
import { TrackList } from './TrackList.jsx'
import { styles } from '../styles.js'

/**
 * The library as artists, each with their albums.
 *
 * A phone has no room for a list of artists beside the albums, so an artist
 * is opened from the list and closed again by tapping it.
 */
export function ArtistsView({ tracks, currentTrack, onPlay }) {
  const artists = groupByArtist(tracks || [])
  const [openArtist, setOpenArtist] = useState(null)

  if (artists.length === 0) {
    return <Text style={styles.empty}>No artists yet.</Text>
  }

  return (
    <View>
      {artists.map(({ artist, albums }) => {
        const open = openArtist === artist

        return (
          <View key={artist} style={styles.section}>
            <Pressable onPress={() => setOpenArtist(open ? null : artist)}>
              <Text style={[styles.sectionTitle, open && styles.rowTitleActive]}>{artist}</Text>
            </Pressable>

            {open &&
              albums.map((album) => (
                <View key={album.album}>
                  <Text style={styles.sectionSubtitle}>{album.album}</Text>
                  <TrackList tracks={album.tracks} currentTrack={currentTrack} onPlay={onPlay} />
                </View>
              ))}
          </View>
        )
      })}
    </View>
  )
}
