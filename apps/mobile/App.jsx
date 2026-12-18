import { useCallback, useEffect, useState } from 'react'
import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native'
import { apiClient, apiScopeFor } from '@eurydice/core'
import { colors } from '@eurydice/theme'
import { createBrokerAuthProvider } from './src/auth/msalBroker'
import { useAudioPlayer } from './src/audio/player'
import { pickAudioFiles } from './src/files/picker'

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

  const signIn = useCallback(async () => {
    setError(null)
    const ok = await apiClient.login()
    setIsAuthenticated(ok)

    if (ok) {
      const library = await apiClient.getTracks()
      setTracks(library)
    }
  }, [])

  const addFiles = useCallback(async () => {
    const files = await pickAudioFiles()

    for (const file of files) {
      await apiClient.uploadTrack(file)
    }

    setTracks(await apiClient.getTracks())
  }, [])

  if (isLoading) {
    return (
      <SafeAreaView style={styles.screen}>
        <Text style={styles.muted}>Loading…</Text>
      </SafeAreaView>
    )
  }

  if (!isAuthenticated) {
    return (
      <SafeAreaView style={styles.screen}>
        <Text style={styles.title}>Eurydice</Text>
        <Text style={styles.muted}>Sign in to access your music library</Text>
        <Pressable style={styles.button} onPress={signIn}>
          <Text style={styles.buttonLabel}>Sign in with Microsoft</Text>
        </Pressable>
        {error && <Text style={styles.error}>{error}</Text>}
      </SafeAreaView>
    )
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView>
        <Text style={styles.title}>Eurydice</Text>
        {tracks.map((track) => (
          <Pressable
            key={track.id}
            style={styles.row}
            onPress={() => player.selectTrack(tracks.indexOf(track))}
          >
            <Text style={styles.trackTitle}>{track.title}</Text>
            <Text style={styles.muted}>{track.artist}</Text>
          </Pressable>
        ))}
        {tracks.length === 0 && <Text style={styles.muted}>No tracks yet.</Text>}
      </ScrollView>
      <Pressable style={styles.button} onPress={addFiles}>
        <Text style={styles.buttonLabel}>Add music</Text>
      </Pressable>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
    padding: 20,
    gap: 12,
  },
  title: {
    fontSize: 28,
    color: colors.accent,
    letterSpacing: 0.1,
  },
  muted: {
    color: colors.textMuted,
    fontSize: 13,
  },
  trackTitle: {
    color: colors.text,
    fontSize: 15,
  },
  row: {
    paddingVertical: 8,
  },
  button: {
    backgroundColor: colors.accent,
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  buttonLabel: {
    color: colors.onAccent,
    fontSize: 15,
  },
  error: {
    color: colors.danger,
  },
})
