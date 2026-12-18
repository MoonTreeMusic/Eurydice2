/**
 * Sign-in for the phone, backed by the MSAL broker.
 *
 * The broker is Microsoft Authenticator or Company Portal: the account is
 * picked there and no password is ever typed into the app. The client gets a
 * token the same way the desktop's does, through the contract in
 * `@eurydice/core`.
 */

import { PublicClientApplication, InteractionType } from 'react-native-msal'
import { apiScopeFor } from '@eurydice/core'

/**
 * Creates the sign-in implementation the phone uses.
 *
 * @param {object} options
 * @param {string} options.clientId
 * @param {string} options.tenantId
 * @param {string} options.audience - the API's resource, `api://<client-id>`
 * @param {string} options.redirectUri
 */
export function createBrokerAuthProvider({ clientId, tenantId, audience, redirectUri }) {
  const scope = apiScopeFor(audience)

  const msal = new PublicClientApplication({
    auth: {
      clientId,
      authority: `https://login.microsoftonline.com/${tenantId}/v2.0`,
      redirectUri,
    },
    cache: {
      cacheLocation: 'local',
    },
  })

  let account = null

  return {
    async initialize() {
      if (!clientId || !tenantId) {
        console.error('[Auth] ERROR: Missing required Azure configuration.')
        throw new Error('Missing Azure configuration. See console for details.')
      }

      const accounts = await msal.getAllAccounts()

      if (accounts.length > 0) {
        account = accounts[0]
        return true
      }

      return false
    },

    async signIn() {
      const result = await msal.acquireToken({
        scopes: [scope],
        prompt: 'select_account',
        interactionType: InteractionType.Broker,
      })

      account = result.account
      return true
    },

    async getToken() {
      const current = account || (await msal.getAllAccounts())[0] || null

      if (current) {
        account = current
      }

      try {
        const result = await msal.acquireTokenSilent({
          scopes: [scope],
          account: current ?? undefined,
        })
        account = result.account ?? current
        return result.accessToken
      } catch (error) {
        console.error('Token acquisition failed:', error)
        return null
      }
    },

    async signOut() {
      account = null

      try {
        await msal.signOut()
      } catch (error) {
        console.error('Failed to sign out:', error)
      }
    },

    getAccount() {
      return account
    },
  }
}
