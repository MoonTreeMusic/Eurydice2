/**
 * Sign-in for the desktop app, backed by MSAL in a browser.
 *
 * The API client does not know about MSAL. It asks for a token and gets one.
 * The mobile app supplies a different implementation of the same contract, so
 * nothing here travels beyond the shape of the interface.
 */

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

/**
 * Creates the sign-in implementation the desktop app uses.
 *
 * @param {object} options
 * @param {string} options.clientId
 * @param {string} options.tenantId
 * @param {string} options.redirectUri
 * @param {string} options.scope - the scope the API's tokens are requested for
 */
export function createMsalAuthProvider({ clientId, tenantId, redirectUri, scope }) {
  let msalInstance = null
  let msalReady = null
  let handledRedirect = false
  let account = null

  async function getMsal() {
    if (!msalReady) {
      msalReady = (async () => {
        const { PublicClientApplication } = await import('@azure/msal-browser')
        const instance = new PublicClientApplication({
          auth: {
            clientId,
            authority: `https://login.microsoftonline.com/${tenantId}/v2.0`,
            redirectUri,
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
          handledRedirect = !!response
        }

        msalInstance = instance
        return instance
      })()
    }
    return msalReady
  }

  return {
    /**
     * Restores a session if there is one.
     *
     * Returns whether the caller should now ask for a token. It should not in
     * the sign-in popup, where the response belongs to the opener, or when a
     * redirect has just been handled.
     */
    async initialize() {
      if (!clientId || !tenantId) {
        console.error('[Auth] ERROR: Missing required Azure configuration.')
        console.error('[Auth] Ensure VITE_AZURE_CLIENT_ID and VITE_AZURE_TENANT_ID are set in .env')
        throw new Error('Missing Azure configuration. See console for details.')
      }

      const msal = await getMsal()

      if (handledRedirect || isPopupWindow()) {
        return false
      }

      const accounts = msal.getAllAccounts()

      if (accounts.length > 0) {
        msal.setActiveAccount(accounts[0])
        account = accounts[0]
        return true
      }

      return false
    },

    /**
     * Signs the user in interactively.
     */
    async signIn() {
      const msal = await getMsal()

      const result = await msal.loginPopup({
        scopes: [scope],
        prompt: 'select_account',
      })
      account = result.account
      msal.setActiveAccount(result.account)

      return true
    },

    /**
     * A token for the API's scope.
     *
     * Silent when the cache has one, interactive when the platform says
     * interaction is required.
     */
    async getToken() {
      const msal = await getMsal()
      const current = account || msal.getAllAccounts()[0] || null

      if (current) {
        msal.setActiveAccount(current)
      }

      try {
        const result = await msal.acquireTokenSilent({
          scopes: [scope],
          account: current ?? undefined,
        })
        account = result.account ?? current
        return result.accessToken
      } catch (error) {
        const needsInteraction =
          error?.name === 'InteractionRequiredAuthError' ||
          error?.name === 'no_account_error' ||
          error?.errorCode === 'no_tokens_found'

        if (!needsInteraction) {
          console.error('Token acquisition failed:', error)
          return null
        }

        try {
          const result = await msal.acquireTokenPopup({
            scopes: [scope],
            account: current ?? undefined,
          })
          account = result.account ?? current
          return result.accessToken
        } catch (popupError) {
          console.error('Interactive token acquisition failed:', popupError)
          return null
        }
      }
    },

    /**
     * Signs the user out.
     *
     * The whole cache is cleared, not just one account's tokens. Clearing an
     * account leaves the account entry behind, and the app then finds it on
     * the next start and signs itself straight back in.
     */
    async signOut() {
      const msal = msalInstance
      account = null

      if (!msal) return

      try {
        await msal.clearCache()
      } catch (error) {
        console.error('Failed to clear token cache:', error)
      } finally {
        msal.setActiveAccount(null)
      }
    },

    getAccount() {
      return account
    },
  }
}
