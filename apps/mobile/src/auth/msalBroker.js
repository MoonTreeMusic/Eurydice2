/**
 * Sign-in for the phone, backed by the MSAL broker.
 *
 * The broker is Microsoft Authenticator or Company Portal: the account is
 * picked there and no password is ever typed into the app. The client gets a
 * token the same way the desktop's does, through the contract in
 * `@eurydice/core`.
 */

import { Platform } from 'react-native'
import PublicClientApplication, { MSALPromptType } from 'react-native-msal'
import { apiScopeFor } from '@eurydice/core'

/**
 * Creates the sign-in implementation the phone uses.
 *
 * @param {object} options
 * @param {string} options.clientId
 * @param {string} options.tenantId
 * @param {string} options.audience - the API's resource, `api://<client-id>`
 * @param {string} options.redirectUri - the iOS redirect URI
 */
export function createBrokerAuthProvider({ clientId, tenantId, audience, redirectUri }) {
  const scope = apiScopeFor(audience)

  const msal = new PublicClientApplication({
    auth: {
      clientId,
      authority: `https://login.microsoftonline.com/${tenantId}/v2.0`,
      // On Android the library derives the redirect URI from the app's own
      // signing certificate, which is the form the app registration holds.
      // iOS uses the bundle identifier instead.
      ...(Platform.OS === 'android' ? {} : { redirectUri }),
    },
    androidConfigOptions: {
      // The Android redirect URI is registered in the app registration, so
      // the broker is allowed to handle the sign-in.
      broker_redirect_uri_registered: true,
    },
  })

  let account = null

  return {
    async initialize() {
      if (!clientId || !tenantId) {
        console.error('[Auth] ERROR: Missing required Azure configuration.')
        throw new Error('Missing Azure configuration. See console for details.')
      }

      await msal.init()

      const accounts = await msal.getAccounts()

      if (accounts.length > 0) {
        account = accounts[0]
        return true
      }

      return false
    },

    async signIn() {
      const result = await msal.acquireToken({
        scopes: [scope],
        promptType: MSALPromptType.SELECT_ACCOUNT,
      })

      if (!result) {
        return false
      }

      account = result.account
      return true
    },

    async getToken() {
      const current = account || (await msal.getAccounts())[0] || null

      if (!current) {
        return null
      }

      account = current

      try {
        const result = await msal.acquireTokenSilent({
          scopes: [scope],
          account: current,
        })

        account = result?.account ?? current

        return result?.accessToken ?? null
      } catch (error) {
        console.error('Token acquisition failed:', error)
        return null
      }
    },

    async signOut() {
      const current = account

      account = null

      if (!current) {
        return
      }

      try {
        await msal.signOut({ account: current })
      } catch (error) {
        console.error('Failed to sign out:', error)
      }
    },

    getAccount() {
      return account
    },
  }
}
