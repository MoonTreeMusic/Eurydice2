import { useCallback, useEffect, useState } from 'react'
import { Alert, Pressable, SafeAreaView, ScrollView, Text } from 'react-native'
import { ViewTabs, PromptDialog } from '@eurydice/ui'
import { apiClient, apiScopeFor } from '@eurydice/core'
import { createBrokerAuthProvider } from './src/auth/msalBroker'
import { useAudioPlayer } from './src/audio/player'
import { pickAudioFiles } from './src/files/picker'
import { AlbumsView } from './src/views/AlbumsView.jsx'
import { ArtistsView } from './src/views/ArtistsView.jsx'
import { LibraryView } from './src/views/LibraryView.jsx'
import { PlaylistsView } from './src/views/PlaylistsView.jsx'
import { PlayerBar } from './src/views/PlayerBar.jsx'
import { styles } from './src/styles.js'

const AUDIENCE = process.env.EXPO_PUBLIC_AZURE_API_AUDIENCE || `api://${process.env.EXPO_PUBLIC_AZURE_CLIENT_ID}`

// On the Android emulator the host machine is 10.0.2.2. `localhost` is the
// emulator itself, and the API is not there.
const API_BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL || 'http://10.0.2.2:3000'

const auth = createBrokerAuthProvider({
  clientId: process.env.EXPO_PUBLIC_AZURE_CLIENT_ID || '',
  tenantId: process.env.EXPO_PUBLIC_AZURE_TENANT_ID || '',
  audience: AUDIENCE,
  redirectUri: 'msauth.com.moorethanmusic.eurydice://auth',
})

apiClient.configure({
  config: { apiBaseUrl: API_BASE_URL },
  auth,
})

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [tracks, setTracks] = useState([])
  const [playlists, setPlaylists] = useState([])
  const [activePlaylist, setActivePlaylist] = useState(null)
  const [view, setView] = useState('library')
  const [askingName, setAskingName] = useState(false)
  const [error, setError] = useState(null)
  const player = useAudioPlayer()

  useEffect(() => {
    const init = async () => {
      try {
        await apiClient.initialize()
        setIsAuthenticated(apiClient.isAuthenticated())
      } catch (initError) {
        setError(initError.message || 'Could not start.')
      } finally {
        setIsLoading(false)
      }
    }
    init()
  }, [])

  // The library belongs to the session, so it is fetched whenever there is
  // one, not only when the user signs in.
  useEffect(() => {
    if (!isAuthenticated) {
      return
    }

    const load = async () => {
      try {
        setTracks(await apiClient.getTracks())
        setPlaylists(await apiClient.getPlaylists())
      } catch (loadError) {
        setError(loadError.message || 'Could not load your library.')
      }
    }

    load()
  }, [isAuthenticated])

  const signIn = useCallback(async () => {
    setError(null)
    const ok = await apiClient.login()
    setIsAuthenticated(ok)
  }, [])

  const addFiles = useCallback(async () => {
    const files = await pickAudioFiles()

    for (const file of files) {
      await apiClient.uploadTrack(file)
    }

    setTracks(await apiClient.getTracks())
  }, [])

  const openPlaylist = useCallback(async (id) => {
    if (!id) {
      setActivePlaylist(null)
      return
    }

    setActivePlaylist(await apiClient.getPlaylistWithTracks(id))
  }, [])

  const createPlaylist = useCallback(async (name) => {
    await apiClient.createPlaylist(name)
    setPlaylists(await apiClient.getPlaylists())
  }, [])

  const deletePlaylist = useCallback((playlist) => {
    Alert.alert(
      `Delete playlist "${playlist.name}"?`,
      'This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await apiClient.deletePlaylist(playlist.id)
            setPlaylists(await apiClient.getPlaylists())
          },
        },
      ]
    )
  }, [])

  const playTrack = useCallback(
    (track, list) => player.playTrack(list || tracks, list ? list.indexOf(track) : 0),
    [player, tracks]
  )

  if (isLoading) {
    return (
      <SafeAreaView style={styles.screen}>
        <Text style={styles.empty}>Loading…</Text>
      </SafeAreaView>
    )
  }

  if (!isAuthenticated) {
    return (
      <SafeAreaView style={styles.screen}>
        <Text style={styles.title}>Eurydice</Text>
        <Text style={styles.empty}>Sign in to access your music library</Text>
        <Pressable style={styles.button} onPress={signIn}>
          <Text style={styles.buttonLabel}>Sign in with Microsoft</Text>
        </Pressable>
        {error && <Text style={styles.error}>{error}</Text>}
      </SafeAreaView>
    )
  }

  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.title}>Eurydice</Text>

      <ViewTabs view={view} onChange={setView} />

      {error && <Text style={styles.error}>{error}</Text>}

      <ScrollView style={styles.content}>
        {view === 'library' && (
          <LibraryView
            tracks={tracks}
            currentTrack={player.currentTrack}
            onPlay={(track) => playTrack(track, tracks)}
          />
        )}

        {view === 'albums' && (
          <AlbumsView
            tracks={tracks}
            currentTrack={player.currentTrack}
            onPlay={(track) => playTrack(track, tracks)}
          />
        )}

        {view === 'artists' && (
          <ArtistsView
            tracks={tracks}
            currentTrack={player.currentTrack}
            onPlay={(track) => playTrack(track, tracks)}
          />
        )}

        {view === 'playlists' && (
          <PlaylistsView
            playlists={playlists}
            activePlaylist={activePlaylist}
            currentTrack={player.currentTrack}
            onOpen={openPlaylist}
            onCreate={() => setAskingName(true)}
            onDelete={deletePlaylist}
            onPlay={(track) => playTrack(track, activePlaylist?.tracks || [])}
          />
        )}
      </ScrollView>

      <PlayerBar player={player} />

      <Pressable style={styles.button} onPress={addFiles}>
        <Text style={styles.buttonLabel}>Add music</Text>
      </Pressable>

      {askingName && (
        <PromptDialog
          title="New playlist name"
          defaultValue="New Playlist"
          confirmLabel="Create"
          onSubmit={(name) => {
            setAskingName(false)
            if (name) {
              createPlaylist(name)
            }
          }}
          onCancel={() => setAskingName(false)}
        />
      )}
    </SafeAreaView>
  )
}
