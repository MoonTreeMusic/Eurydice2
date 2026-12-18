import { describe, it, expect, vi, beforeEach } from 'vitest'

const { PublicClientApplication } = vi.hoisted(() => ({ PublicClientApplication: vi.fn() }))

vi.mock('@azure/msal-browser', () => ({ PublicClientApplication }))

import { createMsalAuthProvider } from './msalBrowser'

function makeMsal(overrides = {}) {
  return {
    initialize: vi.fn(async () => undefined),
    handleRedirectPromise: vi.fn(async () => null),
    getAllAccounts: vi.fn(() => []),
    setActiveAccount: vi.fn(),
    loginPopup: vi.fn(async () => ({ account: { username: 'someone' } })),
    acquireTokenSilent: vi.fn(async () => ({
      accessToken: 'silent-token',
      account: { username: 'someone' },
    })),
    acquireTokenPopup: vi.fn(async () => ({
      accessToken: 'interactive-token',
      account: { username: 'someone' },
    })),
    clearCache: vi.fn(async () => undefined),
    ...overrides,
  }
}

function makeProvider(msal, options = {}) {
  PublicClientApplication.mockImplementation(() => msal)
  return createMsalAuthProvider({
    clientId: 'client-id',
    tenantId: 'tenant-id',
    redirectUri: 'http://localhost:5173',
    scope: 'api://client-id/.default',
    ...options,
  })
}

beforeEach(() => {
  PublicClientApplication.mockReset()
})

describe('signing out', () => {
  it('clears the whole cache, not just one account', async () => {
    // Clearing a single account leaves the account entry in the cache, and the
    // app then signs itself straight back in on the next start.
    const msal = makeMsal()
    const provider = makeProvider(msal)
    await provider.getToken()

    await provider.signOut()

    expect(msal.clearCache).toHaveBeenCalledWith()
    expect(msal.setActiveAccount).toHaveBeenCalledWith(null)
  })

  it('does not throw when MSAL was never started', async () => {
    const provider = makeProvider(makeMsal())

    await expect(provider.signOut()).resolves.toBeUndefined()
  })
})

describe('tokens', () => {
  it('asks silently when the cache has one', async () => {
    const msal = makeMsal()
    const provider = makeProvider(msal)

    const token = await provider.getToken()

    expect(token).toBe('silent-token')
    expect(msal.acquireTokenSilent).toHaveBeenCalled()
    expect(msal.acquireTokenPopup).not.toHaveBeenCalled()
  })

  it('falls back to the popup when the platform requires interaction', async () => {
    const msal = makeMsal({
      acquireTokenSilent: vi.fn(async () => {
        const error = new Error('interaction required')
        error.name = 'InteractionRequiredAuthError'
        throw error
      }),
    })
    const provider = makeProvider(msal)

    const token = await provider.getToken()

    expect(token).toBe('interactive-token')
    expect(msal.acquireTokenPopup).toHaveBeenCalled()
  })

  it('gives up quietly when the failure is not about interaction', async () => {
    const msal = makeMsal({
      acquireTokenSilent: vi.fn(async () => {
        throw new Error('the network is down')
      }),
    })
    const provider = makeProvider(msal)

    await expect(provider.getToken()).resolves.toBeNull()
    expect(msal.acquireTokenPopup).not.toHaveBeenCalled()
  })
})

describe('initializing', () => {
  it('restores the account that was already signed in', async () => {
    const account = { username: 'someone' }
    const msal = makeMsal({ getAllAccounts: vi.fn(() => [account]) })
    const provider = makeProvider(msal)

    await expect(provider.initialize()).resolves.toBe(true)
    expect(msal.setActiveAccount).toHaveBeenCalledWith(account)
    expect(provider.getAccount()).toBe(account)
  })

  it('reports that there is no session to restore', async () => {
    const provider = makeProvider(makeMsal())

    await expect(provider.initialize()).resolves.toBe(false)
  })

  it('refuses to work without the Azure configuration', async () => {
    const provider = makeProvider(makeMsal(), { clientId: '', tenantId: '' })

    await expect(provider.initialize()).rejects.toThrow(/Missing Azure configuration/)
  })
})
