import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { getToken, managedIdentity, defaultCredential } = vi.hoisted(() => ({
  getToken: vi.fn(),
  managedIdentity: vi.fn(),
  defaultCredential: vi.fn(),
}))

vi.mock('@azure/identity', () => ({
  ManagedIdentityCredential: managedIdentity,
  DefaultAzureCredential: defaultCredential,
}))

import { inviteGuest, resetGraphTokenCache } from './tenantGraph.js'
import { config } from '../config/index.js'

const ORIGINAL_CLIENT_ID = config.azure.managedIdentityClientId

function mockGraph(invitation: Record<string, unknown>) {
  global.fetch = vi.fn(async (url: string) => {
    if (String(url).includes('/invitations')) {
      return {
        ok: true,
        status: 201,
        json: async () => invitation,
        text: async () => '',
      } as never
    }
    return { ok: true, status: 200, json: async () => ({}) } as never
  })
}

beforeEach(() => {
  resetGraphTokenCache()
  getToken.mockReset()
  managedIdentity.mockReset()
  defaultCredential.mockReset()
  global.fetch = vi.fn()

  getToken.mockResolvedValue({
    token: 'graph-token',
    expiresOnTimestamp: Date.now() + 3600_000,
  })
  managedIdentity.mockImplementation(() => ({ getToken }))
  defaultCredential.mockImplementation(() => ({ getToken }))
  config.azure.managedIdentityClientId = 'mi-client-id'
})

describe('inviteGuest', () => {
  it('uses the managed identity when the app has one', async () => {
    mockGraph({
      status: 'PendingAcceptance',
      invitedUser: { userPrincipalName: 'user_example.com#EXT#@tenant.onmicrosoft.com' },
    })

    const guest = await inviteGuest('user@example.com', 'User', 'https://example.com/invited')

    expect(managedIdentity).toHaveBeenCalledWith('mi-client-id')
    expect(defaultCredential).not.toHaveBeenCalled()
    expect(guest.userPrincipalName).toBe('user_example.com#EXT#@tenant.onmicrosoft.com')
  })

  it('falls back to the developer credential outside Azure', async () => {
    config.azure.managedIdentityClientId = undefined
    mockGraph({ status: 'PendingAcceptance', invitedUser: { userPrincipalName: 'u#EXT#@t' } })

    await inviteGuest('user@example.com', 'User', 'https://example.com/invited')

    expect(defaultCredential).toHaveBeenCalled()
    expect(managedIdentity).not.toHaveBeenCalled()
  })

  it('sends the invitation with the address and the redirect url', async () => {
    mockGraph({ status: 'PendingAcceptance', invitedUser: { userPrincipalName: 'u#EXT#@t' } })

    await inviteGuest('user@example.com', 'User', 'https://example.com/invited')

    const [url, options] = (global.fetch as unknown as { mock: { calls: [string, Record<string, unknown>][] } }).mock.calls[0]
    expect(String(url)).toContain('/invitations')
    expect(options.headers).toEqual(
      expect.objectContaining({ Authorization: 'Bearer graph-token' })
    )
    expect(JSON.parse(options.body as string)).toEqual({
      invitedUserEmailAddress: 'user@example.com',
      invitedUserDisplayName: 'User',
      inviteRedirectUrl: 'https://example.com/invited',
      sendInvitationMessage: true,
    })
  })

  it('explains what is missing when Graph refuses', async () => {
    global.fetch = vi.fn(async () => ({
      ok: false,
      status: 403,
      text: async () => 'Insufficient privileges',
      json: async () => ({}),
    })) as never

    await expect(
      inviteGuest('user@example.com', 'User', 'https://example.com/invited')
    ).rejects.toThrow(/User.Invite.All/)
  })

  afterEach(() => {
    config.azure.managedIdentityClientId = ORIGINAL_CLIENT_ID
  })
})
