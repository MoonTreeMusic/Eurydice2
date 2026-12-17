import { useState, useEffect, useCallback, useRef } from 'react'
import { ViewTabs, VIEWS } from './components/ViewTabs'
import { LibraryView } from './components/LibraryView'
import { AlbumsView } from './components/AlbumsView'
import { ArtistsView } from './components/ArtistsView'
import { PlaylistsView } from './components/PlaylistsView'
import { PlayerBar } from './components/PlayerBar'
import { PromptDialog } from './components/PromptDialog'
import { AccessRequestDialog } from './components/AccessRequestDialog'
import { AdminView } from './components/AdminView'
import { useAudioPlayer } from './hooks/useAudioPlayer'
import { useAuth, apiClient } from './hooks/useAuth'
import { useAccessRequest } from './hooks/useAccessRequest'

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)}KB`
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`
}

export default function App() {
  const { isAuthenticated, isLoading, login, logout } = useAuth()
  const [libraryTracks, setLibraryTracks] = useState([])
  const [scanProgress, setScanProgress] = useState(null)
  const [view, setView] = useState('library')
  const [query, setQuery] = useState('')
  const [playlists, setPlaylists] = useState([])
  const [activePlaylist, setActivePlaylist] = useState(null)
  const [prompt, setPrompt] = useState(null)
  const [loginError, setLoginError] = useState(null)
  const [me, setMe] = useState(null)
  const [profileError, setProfileError] = useState(null)
  const [pendingApproval, setPendingApproval] = useState(false)
  const [showRequestDialog, setShowRequestDialog] = useState(false)
  const promptResolve = useRef(null)
  const player = useAudioPlayer()
  const accessRequest = useAccessRequest()

  const handleLogin = useCallback(async () => {
    setLoginError(null)
    const success = await login()
    if (!success) {
      const reason = apiClient.lastLoginError
      const detail = reason
        ? [reason.errorCode, reason.errorMessage || reason.message].filter(Boolean).join(' — ')
        : ''
      setLoginError(
        detail
          ? `Login failed: ${detail}`
          : 'Login failed. Please check your Azure configuration and try again.'
      )
    }
  }, [login])

  const handleSignOut = useCallback(async () => {
    await logout()
    // Everything below the login screen belongs to the account that just left.
    // Leaving it in place would show the next sign-in the previous user's
    // library until the first request came back.
    setMe(null)
    setProfileError(null)
    setPendingApproval(false)
    setLibraryTracks([])
    setPlaylists([])
    setActivePlaylist(null)
    setView('library')
    setQuery('')
    player.clearTracks()
  }, [logout, player])

  const askName = useCallback((title, defaultValue = '') => {
    return new Promise((resolve) => {
      promptResolve.current = resolve
      setPrompt({ title, defaultValue })
    })
  }, [])

  const closePrompt = useCallback((value) => {
    setPrompt(null)
    const resolve = promptResolve.current
    promptResolve.current = null
    resolve?.(value)
  }, [])

  const refreshPlaylists = useCallback(() => {
    return apiClient.getPlaylists().then(setPlaylists)
  }, [])

  const refreshActivePlaylist = useCallback(async (id) => {
    const pl = await apiClient.getPlaylistWithTracks(id)
    setActivePlaylist(pl)
    return pl
  }, [])

  useEffect(() => {
    if (!isAuthenticated) {
      setMe(null)
      setPendingApproval(false)
      return
    }

    let cancelled = false

    // `/api/me` is the first call that can be refused by the access gate, so it
    // is what decides between the library and the pending screen.
    apiClient
      .getMe()
      .then((profile) => {
        if (cancelled) return
        setMe(profile)
        setProfileError(null)
        setPendingApproval(false)
      })
      .catch((error) => {
        if (cancelled) return
        if (error?.code === 'AccountNotAllowed') {
          setMe(null)
          setProfileError(null)
          setPendingApproval(true)
          return
        }
        console.error('Could not load profile:', error)
        // Without this the app renders an empty library, which is
        // indistinguishable from having no music in it.
        setProfileError(error?.message || 'Could not load your profile')
      })

    return () => {
      cancelled = true
    }
  }, [isAuthenticated])

  useEffect(() => {
    if (isAuthenticated && me) {
      apiClient.getTracks().then(setLibraryTracks)
      refreshPlaylists()
    }
  }, [isAuthenticated, me, refreshPlaylists])

  const changeView = useCallback((next) => {
    setView(next)
    setQuery('')
  }, [])

  const handleScanFolder = useCallback(async () => {
    const allowedExtensions = me?.allowedExtensions ?? []
    const maxBytes = me?.maxUploadBytes ?? 0

    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    input.accept = allowedExtensions.join(',')

    input.onchange = async (e) => {
      const files = Array.from(e.target.files)
      if (files.length === 0) return

      setScanProgress({ current: 0, total: files.length })

      const problems = []
      let added = 0

      // One request per file, in order. Sending them together used to mean the
      // whole folder had to fit in one base64 body, which capped a selection
      // at about twenty megabytes in total.
      for (const file of files) {
        const extension = `.${file.name.split('.').pop()?.toLowerCase() ?? ''}`

        if (allowedExtensions.length > 0 && !allowedExtensions.includes(extension)) {
          problems.push(`${file.name}: ${extension} is not a supported format`)
        } else if (maxBytes > 0 && file.size > maxBytes) {
          problems.push(`${file.name}: ${formatBytes(file.size)}, the limit is ${formatBytes(maxBytes)}`)
        } else {
          try {
            const result = await apiClient.uploadTrack(file)
            added++
            if (!result.metadataFound) {
              problems.push(`${file.name}: no metadata could be read, so the filename was used as the title`)
            }
          } catch (error) {
            console.error('Upload failed:', file.name, error)
            problems.push(`${file.name}: ${error.message}`)
          }
        }

        setScanProgress((progress) => ({ ...progress, current: progress.current + 1 }))
      }

      if (added > 0) {
        setLibraryTracks(await apiClient.getTracks())
      }

      if (problems.length > 0) {
        alert('Some files could not be added:\n' + problems.join('\n'))
      }

      setScanProgress(null)
    }

    input.click()
  }, [me])

  const handlePlayTrack = useCallback(
    async (track, queueTracks) => {
      const failures = []
      try {
        const playable = await Promise.all(
          queueTracks.map(async (t) => {
            try {
              const { url } = await apiClient.getAudioUrl(t.id)
              console.log('Playback URL:', url)
              return {
                id: t.id,
                name: t.title,
                artist: t.artist,
                url,
              }
            } catch (error) {
              console.error('Could not get an audio URL for', t.id, error)
              failures.push(`${t.name}: ${error.message}`)
              return {
                id: t.id,
                name: t.title,
                artist: t.artist,
                url: null,
              }
            }
          })
        )
        const startIndex = queueTracks.findIndex((t) => t.id === track.id)
        player.loadAndPlayAt(playable, startIndex >= 0 ? startIndex : 0)

        if (failures.length > 0) {
          alert('Could not prepare playback:\n' + failures.join('\n'))
        }
      } catch (error) {
        console.error('Failed to get audio URL:', error)
        alert('Failed to play track: ' + error.message)
      }
    },
    [player]
  )

  const handleRemoveFromLibrary = useCallback(
    async (track) => {
      const ok = window.confirm(
        `Remove "${track.title}" from your library?\n\n` +
          'This deletes the library entry only — the file on disk is not affected, ' +
          'and re-scanning will add it back.'
      )
      if (!ok) return
      await apiClient.deleteTrack(track.id)
      setLibraryTracks((prev) => prev.filter((t) => t.id !== track.id))
      refreshPlaylists()
      if (activePlaylist) refreshActivePlaylist(activePlaylist.id)
    },
    [activePlaylist, refreshPlaylists, refreshActivePlaylist]
  )

  const handleAddToPlaylist = useCallback(
    async (track, playlistId) => {
      await apiClient.addTrackToPlaylist(playlistId, track.id)
      refreshPlaylists()
      if (activePlaylist?.id === playlistId) refreshActivePlaylist(playlistId)
    },
    [activePlaylist, refreshPlaylists, refreshActivePlaylist]
  )

  const handleAddToNewPlaylist = useCallback(
    async (track) => {
      const name = await askName('New playlist name', 'New Playlist')
      if (!name) return
      const pl = await apiClient.createPlaylist(name)
      await apiClient.addTrackToPlaylist(pl.id, track.id)
      await refreshPlaylists()
    },
    [askName, refreshPlaylists]
  )

  const handleCreatePlaylist = useCallback(async () => {
    const name = await askName('New playlist name', 'New Playlist')
    if (!name) return
    const pl = await apiClient.createPlaylist(name)
    await refreshPlaylists()
    await refreshActivePlaylist(pl.id)
  }, [askName, refreshPlaylists, refreshActivePlaylist])

  const handleSelectPlaylist = useCallback(
    (id) => refreshActivePlaylist(id),
    [refreshActivePlaylist]
  )

  const handleDeletePlaylist = useCallback(
    async (id) => {
      const pl = playlists.find((p) => p.id === id)
      if (!window.confirm(`Delete playlist "${pl?.name ?? ''}"? This cannot be undone.`)) return
      await apiClient.deletePlaylist(id)
      await refreshPlaylists()
      setActivePlaylist((cur) => (cur?.id === id ? null : cur))
    },
    [playlists, refreshPlaylists]
  )

  const handleReorderPlaylist = useCallback(
    async (id, trackIds) => {
      await apiClient.reorderPlaylistTracks(id, trackIds)
      refreshActivePlaylist(id)
    },
    [refreshActivePlaylist]
  )

  const handleRemoveFromPlaylist = useCallback(
    async (id, track) => {
      await apiClient.removeTrackFromPlaylist(id, track.id)
      refreshActivePlaylist(id)
      refreshPlaylists()
    },
    [refreshActivePlaylist, refreshPlaylists]
  )

  const menuProps = {
    playlists,
    onAddToPlaylist: handleAddToPlaylist,
    onAddToNewPlaylist: handleAddToNewPlaylist,
    onRemoveFromLibrary: handleRemoveFromLibrary,
  }

  const viewShared = {
    tracks: libraryTracks,
    query,
    currentTrack: player.currentTrack,
    onPlayTrack: handlePlayTrack,
    menuProps,
  }

  const tabs = me?.isAdmin ? [...VIEWS, { id: 'admin', label: 'Admin' }] : VIEWS

  function renderAccessRequest() {
    if (accessRequest.status === 'approved') {
      return (
        <div className="access-status">
          <p>Your account is ready. Check your email for the invitation, then sign in.</p>
          <div className="access-actions">
            <button className="btn-icon btn-primary" onClick={handleLogin}>
              Sign in with Microsoft
            </button>
            <button className="btn-icon" onClick={accessRequest.clear}>
              Start over
            </button>
          </div>
        </div>
      )
    }

    if (accessRequest.status === 'failed') {
      return (
        <div className="access-status">
          <p>We could not send your invitation.</p>
          {accessRequest.error && <p className="access-hint">{accessRequest.error}</p>}
          <div className="access-actions">
            <button className="btn-icon" onClick={accessRequest.clear}>
              Request again
            </button>
          </div>
        </div>
      )
    }

    if (accessRequest.status === 'rejected') {
      return (
        <div className="access-status">
          <p>Your access request was not approved.</p>
          <div className="access-actions">
            <button className="btn-icon" onClick={accessRequest.clear}>
              Request again
            </button>
          </div>
        </div>
      )
    }

    if (accessRequest.requestId) {
      return (
        <div className="access-status">
          <p>Your invitation is on its way. Microsoft will email you a link to accept it.</p>
          <div className="access-actions">
            {accessRequest.pollExpired ? (
              <button className="btn-icon" onClick={accessRequest.refresh}>
                Check again
              </button>
            ) : (
              <span className="access-hint">Checking for updates…</span>
            )}
            <button className="btn-icon" onClick={accessRequest.clear}>
              Start over
            </button>
          </div>
        </div>
      )
    }

    return (
      <button className="btn-link" onClick={() => setShowRequestDialog(true)}>
        Request access
      </button>
    )
  }

  if (isLoading) {
    return (
      <div className="app">
        <div className="loading">Loading...</div>
      </div>
    )
  }

  if (!isAuthenticated) {
    return (
      <div className="app">
        <div className="login-screen">
          <h1>Eurydice</h1>
          <p>Sign in to access your music library</p>
          <button className="btn-primary" onClick={handleLogin}>
            Sign in with Microsoft
          </button>
          {loginError && <p className="login-error">{loginError}</p>}
          {renderAccessRequest()}
        </div>
        {showRequestDialog && (
          <AccessRequestDialog
            isSubmitting={accessRequest.isSubmitting}
            error={accessRequest.error}
            onCancel={() => setShowRequestDialog(false)}
            onSubmit={async (email, note) => {
              const ok = await accessRequest.submit(email, note)
              if (ok) setShowRequestDialog(false)
            }}
          />
        )}
      </div>
    )
  }

  if (pendingApproval) {
    return (
      <div className="app">
        <div className="login-screen">
          <h1>Eurydice</h1>
          <p>Your account has not been approved yet.</p>
          <p className="access-hint">
            You are signed in, but an administrator still has to approve this address before your
            library is created.
          </p>
          <button className="btn-icon" onClick={handleSignOut}>
            Sign out
          </button>
        </div>
      </div>
    )
  }

  function renderView() {
    if (view === 'admin' && me?.isAdmin) {
      return <AdminView />
    }
    if (view === 'playlists') {
      return (
        <PlaylistsView
          playlists={playlists}
          activePlaylist={activePlaylist}
          query={query}
          currentTrack={player.currentTrack}
          onPlayTrack={handlePlayTrack}
          onCreatePlaylist={handleCreatePlaylist}
          onSelectPlaylist={handleSelectPlaylist}
          onDeletePlaylist={handleDeletePlaylist}
          onReorderPlaylist={handleReorderPlaylist}
          onRemoveFromPlaylist={handleRemoveFromPlaylist}
          menuProps={menuProps}
        />
      )
    }
    if (profileError) {
      return (
        <div className="empty-state">
          <div className="empty-icon">!</div>
          <p className="empty-message">Could not load your library</p>
          <p className="access-hint">{profileError}</p>
          <p className="access-hint">
            The sign-in succeeded, but the API refused the request. The API log has the reason.
          </p>
        </div>
      )
    }
    if (libraryTracks.length === 0) {
      return (
        <div className="empty-state">
          <div className="empty-icon">♪</div>
          {me && me.provisioned === false ? (
            <p className="empty-message">Welcome to Eurydice — your library is ready. Add your first tracks.</p>
          ) : (
            <p className="empty-message">No music in library</p>
          )}
          <button className="btn-icon" onClick={handleScanFolder}>
            Scan a Folder
          </button>
        </div>
      )
    }
    if (view === 'albums') return <AlbumsView {...viewShared} />
    if (view === 'artists') return <ArtistsView {...viewShared} />
    return <LibraryView {...viewShared} />
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1 className="app-title">Eurydice</h1>
        <ViewTabs view={view} onChange={changeView} views={tabs} />
        <div className="header-actions">
          <input
            className="search-input"
            type="search"
            placeholder="Search…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search tracks"
          />
          {scanProgress ? (
            <span className="scan-status">
              Scanning {scanProgress.current}/{scanProgress.total || '…'}
            </span>
          ) : (
            <button className="btn-icon" onClick={handleScanFolder}>
              + Scan Folder
            </button>
          )}
          <button className="btn-icon" onClick={handleSignOut}>
            Sign out
          </button>
        </div>
      </header>

      <main className="app-main">{renderView()}</main>

      <PlayerBar player={player} />

      {prompt && (
        <PromptDialog
          title={prompt.title}
          defaultValue={prompt.defaultValue}
          onSubmit={(value) => closePrompt(value)}
          onCancel={() => closePrompt(null)}
        />
      )}
    </div>
  )
}