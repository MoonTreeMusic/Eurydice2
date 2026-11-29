class EurydiceApiClient {
  constructor() {
    this.accessToken = null
    this.account = null
    this.apiBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000'
    this.msalInstance = null
    this.msalReady = null
  }

  get clientId() {
    return import.meta.env.VITE_AZURE_CLIENT_ID || ''
  }

  get tenantId() {
    return import.meta.env.VITE_AZURE_TENANT_ID || ''
  }

  // The API validates `aud` against AZURE_API_AUDIENCE (api://<client-id>), so
  // the scope has to carry that same resource URI. Requesting a bare
  // "<client-id>/.default" produces a token the API rejects.
  get apiScope() {
    return import.meta.env.VITE_AZURE_API_AUDIENCE || `api://${this.clientId}`
  }

  get redirectUri() {
    return import.meta.env.VITE_AZURE_REDIRECT_URI || 'http://localhost:5173'
  }

  async getMsal() {
    if (!this.msalReady) {
      this.msalReady = (async () => {
        const { PublicClientApplication } = await import('@azure/msal-browser')
        const instance = new PublicClientApplication({
          auth: {
            clientId: this.clientId,
            authority: `https://login.microsoftonline.com/${this.tenantId}/v2.0`,
            redirectUri: this.redirectUri,
          },
          cache: {
            cacheLocation: 'sessionStorage',
          },
        })
        await instance.initialize()
        this.msalInstance = instance
        return instance
      })()
    }
    return this.msalReady
  }

  async initialize() {
    if (!this.clientId || !this.tenantId) {
      console.error('[ApiClient] ERROR: Missing required Azure configuration.')
      console.error('[ApiClient] Ensure VITE_AZURE_CLIENT_ID and VITE_AZURE_TENANT_ID are set in .env')
      throw new Error('Missing Azure configuration. See console for details.')
    }

    const msal = await this.getMsal()
    const accounts = msal.getAllAccounts()

    if (accounts.length > 0) {
      msal.setActiveAccount(accounts[0])
      this.account = accounts[0]
      // Restore the session without prompting. A failure here just means the
      // user has to sign in again.
      await this.acquireToken()
    }
  }

  async login() {
    const msal = await this.getMsal()

    try {
      const result = await msal.loginPopup({
        scopes: [this.apiScope],
        prompt: 'select_account',
      })
      this.account = result.account
      msal.setActiveAccount(result.account)

      if (result.accessToken) {
        this.accessToken = result.accessToken
        return true
      }

      return await this.acquireToken()
    } catch (error) {
      console.error('Login failed:', error)
      return false
    }
  }

  /**
   * Acquires an access token, silently when possible and interactively when
   * interaction is required. This is the path used both for initial sign-in
   * and for recovering from a 401.
   */
  async acquireToken() {
    const msal = await this.getMsal()
    const account = this.account || msal.getAllAccounts()[0] || null

    if (account) {
      msal.setActiveAccount(account)
    }

    try {
      const result = await msal.acquireTokenSilent({
        scopes: [this.apiScope],
        account: account ?? undefined,
      })
      this.accessToken = result.accessToken
      this.account = result.account ?? account
      return true
    } catch (error) {
      const needsInteraction =
        error?.name === 'InteractionRequiredAuthError' ||
        error?.name === 'no_account_error' ||
        error?.errorCode === 'no_tokens_found'

      if (!needsInteraction) {
        console.error('Token acquisition failed:', error)
        return false
      }

      try {
        const result = await msal.acquireTokenPopup({
          scopes: [this.apiScope],
          account: account ?? undefined,
        })
        this.accessToken = result.accessToken
        this.account = result.account ?? account
        return true
      } catch (popupError) {
        console.error('Interactive token acquisition failed:', popupError)
        return false
      }
    }
  }

  async logout() {
    const msal = this.msalInstance
    this.accessToken = null
    this.account = null

    if (!msal) return

    const account = msal.getAllAccounts()[0]
    msal.setActiveAccount(null)

    if (account) {
      try {
        await msal.clearCache({ account })
      } catch (error) {
        console.error('Failed to clear token cache:', error)
      }
    }
  }

  async ensureAuthenticated() {
    if (!this.accessToken) {
      return await this.acquireToken()
    }
    return true
  }

  async request(url, options, accessToken) {
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
      ...options.headers,
    }

    try {
      return await fetch(url, { ...options, headers })
    } catch (error) {
      throw new Error(
        `Network error contacting ${url}: ${error.message}. ` +
          'Is the API server running? (cd api; npm run dev)'
      )
    }
  }

  async fetch(endpoint, options = {}) {
    const authResult = await this.ensureAuthenticated()
    if (!authResult) {
      throw new Error('Authentication failed')
    }

    const url = `${this.apiBaseUrl}${endpoint}`
    console.log(`Fetching: ${url}`)

    let response = await this.request(url, options, this.accessToken)

    if (response.status === 401) {
      // The token may simply have expired - get a new one and retry once.
      console.log('Got 401, refreshing token and retrying...')
      this.accessToken = null
      const refreshed = await this.acquireToken()
      if (refreshed) {
        response = await this.request(url, options, this.accessToken)
      }
    }

    if (response.status === 401) {
      this.accessToken = null
      throw new Error('Token expired or invalid')
    }

    if (!response.ok) {
      const body = await response.text().catch(() => '')
      let message = ''
      try {
        message = JSON.parse(body).message || ''
      } catch {
        message = body.slice(0, 200)
      }
      throw new Error(message || `API error: ${response.status}`)
    }

    if (response.status === 204) return null
    return response.json()
  }

  async getMe() {
    return this.fetch('/api/me')
  }

  async getTracks() {
    const data = await this.fetch('/api/library/tracks')
    return data.tracks
  }

  async scanFolder(files) {
    return this.fetch('/api/library/scan', {
      method: 'POST',
      body: JSON.stringify({ files }),
    })
  }

  async deleteTrack(id) {
    return this.fetch(`/api/library/tracks/${id}`, { method: 'DELETE' })
  }

  async getSetting(key) {
    const data = await this.fetch(`/api/library/settings/${encodeURIComponent(key)}`)
    return data.value
  }

  async setSetting(key, value) {
    return this.fetch(`/api/library/settings/${encodeURIComponent(key)}`, {
      method: 'PUT',
      body: JSON.stringify({ value }),
    })
  }

  async getPlaylists() {
    const data = await this.fetch('/api/playlists')
    return data.playlists
  }

  async getPlaylistWithTracks(id) {
    return this.fetch(`/api/playlists/${id}`)
  }

  async createPlaylist(name) {
    return this.fetch('/api/playlists', {
      method: 'POST',
      body: JSON.stringify({ name }),
    })
  }

  async renamePlaylist(id, name) {
    return this.fetch(`/api/playlists/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ name }),
    })
  }

  async deletePlaylist(id) {
    return this.fetch(`/api/playlists/${id}`, { method: 'DELETE' })
  }

  async addTrackToPlaylist(playlistId, trackId) {
    return this.fetch(`/api/playlists/${playlistId}/tracks`, {
      method: 'POST',
      body: JSON.stringify({ trackId }),
    })
  }

  async removeTrackFromPlaylist(playlistId, trackId) {
    return this.fetch(`/api/playlists/${playlistId}/tracks/${trackId}`, {
      method: 'DELETE',
    })
  }

  async reorderPlaylistTracks(playlistId, trackIds) {
    return this.fetch(`/api/playlists/${playlistId}/tracks`, {
      method: 'PUT',
      body: JSON.stringify({ trackIds }),
    })
  }

  async getAudioUrl(trackId) {
    const data = await this.fetch(`/api/audio/${trackId}/url`)
    return { url: data.url, expiresAt: data.expiresAt }
  }

  getAccount() {
    return this.account
  }

  isAuthenticated() {
    return !!this.accessToken
  }
}

export const apiClient = new EurydiceApiClient()
