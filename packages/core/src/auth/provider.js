/**
 * The contract the API client needs from a sign-in implementation.
 *
 * The client asks for a token and gets one. It does not know whether the
 * token came from MSAL in a browser, from the MSAL broker on a phone, or
 * from something else entirely.
 *
 * @typedef {object} AuthProvider
 * @property {() => Promise<boolean>} initialize
 *   Restores a session if there is one. Returns whether the caller should
 *   now ask for a token: it should not in a sign-in popup, where the
 *   response belongs to the opener, nor when a redirect has just been
 *   handled.
 * @property {() => Promise<boolean>} signIn
 *   Signs the user in interactively.
 * @property {() => Promise<string|null>} getToken
 *   A token for the API's scope: silent when the cache has one, interactive
 *   when the platform says interaction is required, and null when it could
 *   not be obtained.
 * @property {() => Promise<void>} signOut
 *   Signs the user out.
 * @property {() => object|null} getAccount
 *   The signed-in account, if there is one.
 */

export {}
