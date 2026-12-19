import { Pressable, Text, View } from 'react-native'
import { TrackList } from './TrackList.jsx'
import { styles } from '../styles.js'

/**
 * The user's playlists.
 *
 * A playlist is opened from the list, and its tracks are shown until the list
 * is asked for again. A long press on a playlist deletes it.
 */
export function PlaylistsView({
  playlists,
  activePlaylist,
  currentTrack,
  onOpen,
  onCreate,
  onDelete,
  onPlay,
}) {
  if (activePlaylist) {
    return (
      <View>
        <Pressable onPress={() => onOpen(null)} style={styles.back}>
          <Text style={styles.backLabel}>‹ Playlists</Text>
        </Pressable>
        <Text style={styles.sectionTitle}>{activePlaylist.name}</Text>
        <TrackList
          tracks={activePlaylist.tracks}
          currentTrack={currentTrack}
          onPlay={onPlay}
          showAlbum
        />
      </View>
    )
  }

  return (
    <View>
      <Pressable style={styles.button} onPress={onCreate}>
        <Text style={styles.buttonLabel}>New playlist</Text>
      </Pressable>

      {playlists.length === 0 ? (
        <Text style={styles.empty}>No playlists yet.</Text>
      ) : (
        playlists.map((playlist) => (
          <Pressable
            key={playlist.id}
            onPress={() => onOpen(playlist.id)}
            onLongPress={() => onDelete(playlist)}
            style={styles.row}
          >
            <Text style={styles.rowTitle}>{playlist.name}</Text>
            <Text style={styles.rowMeta}>{playlist.trackIds?.length ?? 0} tracks</Text>
          </Pressable>
        ))
      )}
    </View>
  )
}
