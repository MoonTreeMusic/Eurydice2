/**
 * An error carrying the API's typed error code.
 *
 * `code` is what the UI branches on — notably `AccountNotAllowed`, which means
 * the caller is signed in but has not been approved yet, and must render the
 * pending screen rather than a generic error.
 */
export class ApiError extends Error {
  constructor(message, status, code) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

export class EurydiceApiClient {
  constructor() {
    this.accessToken = null
    this.account = null
    this.apiBaseUrl = 'http://localhost:3000'
    this.auth = null
    this.lastLoginError = null
  }

  /**
   * Gives the client its configuration and its sign-in implementation.
   *
   * Both are injected rather than read from the environment, so the client
   * carries no assumption about the platform it runs on. The desktop app
   * supplies MSAL; the mobile app supplies something else.
   */
  configure({ config = {}, auth = null } = {}) {
    if (config.apiBaseUrl) {
      this.apiBaseUrl = config.apiBaseUrl
    }
    this.auth = auth
  }

  requireAuth() {
    if (!this.auth) {
      throw new Error('The API client has no sign-in implementation. Call configure() first.')
    }
    return this.auth
  }

  async initialize() {
    const auth = this.requireAuth()
    const restored = await auth.initialize()

    if (!restored) {
      return
    }

    this.account = auth.getAccount()
    // Restore the session without prompting. A failure here just means the
    // user has to sign in again.
    await this.acquireToken()
  }

  async login() {
    const auth = this.requireAuth()

    try {
      const signedIn = await auth.signIn()

      if (!signedIn) {
        return false
      }

      this.account = auth.getAccount()
      await this.acquireToken()
      return true
    } catch (error) {
      console.error('Login failed:', error)
      // Keep the reason: the generic "check your Azure configuration" message
      // hides whether the popup was blocked, the flow was cancelled, or the
      // token request itself failed.
      this.lastLoginError = error
      return false
    }
  }

  /**
   * Acquires an access token, silently when possible and interactively when
   * interaction is required. This is the path used both for initial sign-in
   * and for recovering from a 401.
   */
  async acquireToken() {
    const auth = this.requireAuth()
    const token = await auth.getToken()

    this.accessToken = token || null
    this.account = auth.getAccount() ?? this.account

    return !!this.accessToken
  }

  async logout() {
    this.accessToken = null
    this.account = null

    if (!this.auth) return

    try {
      await this.auth.signOut()
    } catch (error) {
      console.error('Failed to sign out:', error)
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
      // Carry the API's reason through. Collapsing every 401 into "token
      // expired or invalid" hid the difference between an expired token, a
      // rejected audience and a token the API refuses to accept at all.
      throw await this.toApiError(response)
    }

    if (!response.ok) {
      throw await this.toApiError(response)
    }

    if (response.status === 204) return null
    return response.json()
  }

  async toApiError(response) {
    const body = await response.text().catch(() => '')
    let message = ''
    let code = ''
    try {
      const parsed = JSON.parse(body)
      message = parsed.message || ''
      code = parsed.error || ''
    } catch {
      message = body.slice(0, 200)
    }
    return new ApiError(message || `API error: ${response.status}`, response.status, code)
  }

  /**
   * Fetch for the endpoints that are deliberately unauthenticated.
   *
   * The access-request routes must work for someone who cannot sign in yet, so
   * no token is acquired and no Authorization header is sent.
   */
  async fetchPublic(endpoint, options = {}) {
    const url = `${this.apiBaseUrl}${endpoint}`
    const headers = { 'Content-Type': 'application/json', ...options.headers }

    let response
    try {
      response = await fetch(url, { ...options, headers })
    } catch (error) {
      throw new Error(
        `Network error contacting ${url}: ${error.message}. ` +
          'Is the API server running? (cd api; npm run dev)'
      )
    }

    if (!response.ok) {
      throw await this.toApiError(response)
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

  /**
   * Uploads one file and returns the track it became.
   *
   * The body is the file's bytes, not a base64 copy of them, so nothing is
   * inflated on the way up and a folder of any size works: each file is its
   * own request. The filename travels in the query string because a body sent
   * as raw bytes carries no name of its own.
   *
   * A browser's `File` is a body in its own right, so the desktop hands one
   * over. A phone has no `File`, and its fetch will only take a string, a
   * `Blob` or the bytes themselves, so it hands over `{ name, body }` with
   * the bytes read from the file.
   */
  async uploadTrack(file) {
    const params = new URLSearchParams({ filename: file.name })
    const data = await this.fetch(`/api/library/tracks?${params.toString()}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: file.body ?? file,
    })
    return data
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

  async requestAccess(email, note) {
    return this.fetchPublic('/api/access-requests', {
      method: 'POST',
      body: JSON.stringify({ email, note }),
    })
  }

  async getAccessRequestStatus(id) {
    return this.fetchPublic(`/api/access-requests/${encodeURIComponent(id)}`)
  }

  async getAccessRequests() {
    const data = await this.fetch('/api/admin/access-requests')
    return data.requests
  }

  async approveAccessRequest(id) {
    return this.fetch(`/api/admin/access-requests/${encodeURIComponent(id)}/approve`, {
      method: 'POST',
    })
  }

  async rejectAccessRequest(id) {
    return this.fetch(`/api/admin/access-requests/${encodeURIComponent(id)}/reject`, {
      method: 'POST',
    })
  }

  getAccount() {
    return this.account
  }

  isAuthenticated() {
    return !!this.accessToken
  }
}

export const apiClient = new EurydiceApiClient()
