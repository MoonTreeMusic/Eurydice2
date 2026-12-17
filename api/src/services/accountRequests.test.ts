import { describe, it, expect, vi, beforeEach } from 'vitest'

const {
  accountsCreatedToday,
  countOpenRequestsByEmail,
  createAccessRequest,
  findRequestByEmail,
  markRequestApproved,
  markRequestFailed,
  recordAccountCreated,
  recordApproval,
  inviteGuest,
} = vi.hoisted(() => ({
  accountsCreatedToday: vi.fn(),
  countOpenRequestsByEmail: vi.fn(),
  createAccessRequest: vi.fn(),
  findRequestByEmail: vi.fn(),
  markRequestApproved: vi.fn(),
  markRequestFailed: vi.fn(),
  recordAccountCreated: vi.fn(),
  recordApproval: vi.fn(),
  inviteGuest: vi.fn(),
}))

vi.mock('./accessRegistry.js', () => ({
  accountsCreatedToday,
  countOpenRequestsByEmail,
  createAccessRequest,
  findRequestByEmail,
  markRequestApproved,
  markRequestFailed,
  recordAccountCreated,
  recordApproval,
}))

vi.mock('./tenantGraph.js', () => ({ inviteGuest }))

import { requestAccess } from './accountRequests.js'
import { config } from '../config/index.js'

const REQUEST = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'user@example.com',
  requestedAt: 1,
  status: 'pending' as const,
}

beforeEach(() => {
  accountsCreatedToday.mockReset()
  countOpenRequestsByEmail.mockReset()
  createAccessRequest.mockReset()
  findRequestByEmail.mockReset()
  markRequestApproved.mockReset()
  markRequestFailed.mockReset()
  recordAccountCreated.mockReset()
  recordApproval.mockReset()
  inviteGuest.mockReset()

  findRequestByEmail.mockResolvedValue(null)
  createAccessRequest.mockResolvedValue(REQUEST)
  accountsCreatedToday.mockResolvedValue(0)
  countOpenRequestsByEmail.mockResolvedValue(0)
  inviteGuest.mockResolvedValue({
    userPrincipalName: 'user_example.com#EXT#@tenant.onmicrosoft.com',
    status: 'PendingAcceptance',
  })
  config.limits.maxNewAccountsPerDay = 50
})

describe('requestAccess', () => {
  it('invites the address and approves it without anyone deciding', async () => {
    const outcome = await requestAccess('user@example.com', 'note', 'https://example.com/invited')

    expect(outcome.kind).toBe('created')
    expect(inviteGuest).toHaveBeenCalledWith('user@example.com', 'User', 'https://example.com/invited')
    expect(recordApproval).toHaveBeenCalledWith('user@example.com', 'auto')
    expect(recordApproval).toHaveBeenCalledWith(
      'user_example.com#EXT#@tenant.onmicrosoft.com',
      'auto'
    )
    expect(markRequestApproved).toHaveBeenCalledWith(REQUEST.id)
    expect(recordAccountCreated).toHaveBeenCalled()
  })

  it('builds a display name out of the address', async () => {
    await requestAccess('jane.doe@example.com', undefined, 'https://example.com/invited')
    expect(inviteGuest).toHaveBeenCalledWith(
      'jane.doe@example.com',
      'Jane Doe',
      'https://example.com/invited'
    )
  })

  it('returns the existing request when the address is already approved', async () => {
    findRequestByEmail.mockResolvedValue({ ...REQUEST, status: 'approved' })

    const outcome = await requestAccess('user@example.com', undefined, 'https://example.com/invited')

    expect(outcome.kind).toBe('existing')
    expect(inviteGuest).not.toHaveBeenCalled()
    expect(recordAccountCreated).not.toHaveBeenCalled()
  })

  it('refuses a second request while one is in progress', async () => {
    findRequestByEmail.mockResolvedValue({ ...REQUEST, status: 'pending' })
    countOpenRequestsByEmail.mockResolvedValue(1)

    const outcome = await requestAccess('user@example.com', undefined, 'https://example.com/invited')

    expect(outcome.kind).toBe('addressLimit')
    expect(inviteGuest).not.toHaveBeenCalled()
  })

  it('allows another request when the address limit allows it', async () => {
    findRequestByEmail.mockResolvedValue({ ...REQUEST, status: 'pending' })
    countOpenRequestsByEmail.mockResolvedValue(0)
    config.limits.maxOpenRequestsPerAddress = 1

    const outcome = await requestAccess('user@example.com', undefined, 'https://example.com/invited')

    expect(outcome.kind).toBe('created')
  })

  it('stops at the daily cap', async () => {
    accountsCreatedToday.mockResolvedValue(50)

    const outcome = await requestAccess('user@example.com', undefined, 'https://example.com/invited')

    expect(outcome).toEqual({ kind: 'dailyLimit', limit: 50 })
    expect(inviteGuest).not.toHaveBeenCalled()
  })

  it('does not invite once the daily cap is reached', async () => {
    config.limits.maxNewAccountsPerDay = 1
    accountsCreatedToday.mockResolvedValue(1)

    const outcome = await requestAccess('user@example.com', undefined, 'https://example.com/invited')

    expect(outcome.kind).toBe('dailyLimit')
  })

  it('marks the request failed and reports why when the invitation fails', async () => {
    inviteGuest.mockRejectedValue(new Error('Insufficient privileges to complete the operation.'))

    const outcome = await requestAccess('user@example.com', undefined, 'https://example.com/invited')

    expect(outcome.kind).toBe('inviteFailed')
    expect(markRequestFailed).toHaveBeenCalledWith(
      REQUEST.id,
      'Insufficient privileges to complete the operation.'
    )
    expect(recordApproval).not.toHaveBeenCalled()
    expect(recordAccountCreated).not.toHaveBeenCalled()
  })
})
