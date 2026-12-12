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

/**
 * Whether this window is the sign-in popup opened by MSAL.
 *
 * MSAL's popup flow works by the *opener* polling the popup's URL for the
 * authorization response and then redeeming it. The popup page must therefore
 * leave the response in its URL and must not process it itself — calling
 * `handleRedirectPromise()` in the popup strips the `?code=` before the opener
 * has read it.
 */
function isPopupWindow() {
  return typeof window !== 'undefined' && !!window.opener
}

class EurydiceApiClient {
  constructor() {
    this.accessToken = null
    this.account = null
    this.apiBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000'
    this.msalInstance = null
    this.msalReady = null
    this.handledRedirect = false
  }

  get clientId() {
    return import.meta.env.VITE_AZURE_CLIENT_ID || ''
  }

  get tenantId() {
    return import.meta.env.VITE_AZURE_TENANT_ID || ''
  }

  // The API validates `aud` against AZURE_API_AUDIENCE (api://<client-id>), so
  // the scope has to carry that same resource URI.
  get apiAudience() {
    return import.meta.env.VITE_AZURE_API_AUDIENCE || `api://${this.clientId}`
  }

  // A bare resource URI is not a valid scope. Entra splits it at the second
  // slash, reads the resource as "api:/" and the rest as a scope name, and
  // answers AADSTS500011 because no resource principal called "api:/" exists.
  // The scope has to name a permission on the resource, so ask for the
  // default set — the delegated permissions configured against this resource.
  get apiScope() {
    const audience = this.apiAudience
    return audience.endsWith('/.default') ? audience : `${audience}/.default`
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

        // A redirect lands back on this page with the auth response in its URL.
        // Only the main window handles it: in the popup the response belongs to
        // the opener, which polls for it and redeems it.
        if (!isPopupWindow()) {
          const response = await instance.handleRedirectPromise().catch((error) => {
            console.error('[Auth] Could not handle the redirect response:', error)
            return null
          })
          this.handledRedirect = !!response
        }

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

    if (this.handledRedirect || isPopupWindow()) {
      return
    }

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

    try {
      // The whole cache is cleared, not just one account's tokens. Clearing an
      // account leaves the account entry behind, and the app then finds it on
      // the next start and signs itself straight back in.
      await msal.clearCache()
    } catch (error) {
      console.error('Failed to clear token cache:', error)
    } finally {
      msal.setActiveAccount(null)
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
   */
  async uploadTrack(file) {
    const params = new URLSearchParams({ filename: file.name })
    const data = await this.fetch(`/api/library/tracks?${params.toString()}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: file,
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
