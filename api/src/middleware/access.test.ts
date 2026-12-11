import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { isApproved, ensureUserContainer, ensureAccount } = vi.hoisted(() => ({
  isApproved: vi.fn(),
  ensureUserContainer: vi.fn(),
  ensureAccount: vi.fn(),
}))

vi.mock('../services/accessRegistry.js', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, isApproved }
})

vi.mock('../services/blobStorage.js', () => ({ ensureUserContainer, ensureAccount }))

import { config } from '../config/index.js'
import { accessGate, isAdminAddress, requireAdmin } from './access.js'

interface MockResponse {
  statusCode: number
  body: { error?: string; message?: string } | null
  status(code: number): MockResponse
  json(payload: unknown): MockResponse
}

function makeResponse(): MockResponse {
  const res: MockResponse = {
    statusCode: 0,
    body: null,
    status(code: number) {
      res.statusCode = code
      return res
    },
    json(payload: unknown) {
      res.body = payload as MockResponse['body']
      return res
    },
  }
  return res
}

function makeRequest(email?: string) {
  return { user: email ? { alias: 'alias-aaa', email, accessToken: 'token' } : undefined } as never
}

const ORIGINAL = {
  requestEnabled: config.account.requestEnabled,
  allowlist: config.account.allowlist,
  adminEmails: config.account.adminEmails,
}

beforeEach(() => {
  isApproved.mockReset()
  ensureUserContainer.mockReset()
  ensureAccount.mockReset()
  isApproved.mockResolvedValue(false)
  config.account.requestEnabled = true
  config.account.allowlist = []
  config.account.adminEmails = []
})

afterEach(() => {
  config.account.requestEnabled = ORIGINAL.requestEnabled
  config.account.allowlist = ORIGINAL.allowlist
  config.account.adminEmails = ORIGINAL.adminEmails
})

describe('accessGate', () => {
  it('does not apply at all while access requests are disabled', async () => {
    config.account.requestEnabled = false
    const res = makeResponse()
    const next = vi.fn()

    await accessGate(makeRequest('user@example.com'), res as never, next)

    expect(next).toHaveBeenCalledTimes(1)
    expect(res.statusCode).toBe(0)
    expect(isApproved).not.toHaveBeenCalled()
  })

  it('passes an address on the static allowlist without consulting the store', async () => {
    config.account.allowlist = ['User@Example.com']
    const next = vi.fn()

    await accessGate(makeRequest('user@example.com'), makeResponse() as never, next)

    expect(next).toHaveBeenCalledTimes(1)
    expect(isApproved).not.toHaveBeenCalled()
  })

  it('passes an address that has an approval', async () => {
    isApproved.mockResolvedValue(true)
    const next = vi.fn()

    await accessGate(makeRequest('user@example.com'), makeResponse() as never, next)

    expect(next).toHaveBeenCalledTimes(1)
  })

  it('rejects an unknown address with 403 and creates no container', async () => {
    const res = makeResponse()
    const next = vi.fn()

    await accessGate(makeRequest('stranger@example.com'), res as never, next)

    expect(res.statusCode).toBe(403)
    expect(res.body?.error).toBe('AccountNotAllowed')
    expect(next).not.toHaveBeenCalled()
    expect(ensureUserContainer).not.toHaveBeenCalled()
    expect(ensureAccount).not.toHaveBeenCalled()
  })

  it('rejects a token that carries no usable address', async () => {
    const res = makeResponse()
    const next = vi.fn()

    await accessGate(makeRequest(undefined), res as never, next)

    expect(res.statusCode).toBe(403)
    expect(next).not.toHaveBeenCalled()
    expect(isApproved).not.toHaveBeenCalled()
  })

  it('fails closed when the approval store is unreachable', async () => {
    isApproved.mockRejectedValue(new Error('storage unavailable'))
    const res = makeResponse()
    const next = vi.fn()

    await accessGate(makeRequest('user@example.com'), res as never, next)

    expect(res.statusCode).toBe(500)
    expect(next).not.toHaveBeenCalled()
    expect(ensureUserContainer).not.toHaveBeenCalled()
  })
})

describe('requireAdmin', () => {
  it('allows an address listed in ACCOUNT_ADMIN_EMAILS', () => {
    config.account.adminEmails = ['Admin@Example.com']
    const next = vi.fn()

    requireAdmin(makeRequest('admin@example.com'), makeResponse() as never, next)

    expect(next).toHaveBeenCalledTimes(1)
  })

  it('refuses a signed-in user who is not an administrator', () => {
    config.account.adminEmails = ['admin@example.com']
    const res = makeResponse()
    const next = vi.fn()

    requireAdmin(makeRequest('user@example.com'), res as never, next)

    expect(res.statusCode).toBe(403)
    expect(res.body?.error).toBe('Forbidden')
    expect(next).not.toHaveBeenCalled()
  })

  it('refuses a token with no address', () => {
    config.account.adminEmails = ['admin@example.com']
    const res = makeResponse()
    const next = vi.fn()

    requireAdmin(makeRequest(undefined), res as never, next)

    expect(res.statusCode).toBe(403)
    expect(next).not.toHaveBeenCalled()
  })

  it('refuses everyone when no administrators are configured', () => {
    const res = makeResponse()
    const next = vi.fn()

    requireAdmin(makeRequest('user@example.com'), res as never, next)

    expect(res.statusCode).toBe(403)
    expect(next).not.toHaveBeenCalled()
  })
})

describe('isAdminAddress', () => {
  it('matches case-insensitively and rejects an absent address', () => {
    config.account.adminEmails = ['admin@example.com']
    expect(isAdminAddress('Admin@Example.com')).toBe(true)
    expect(isAdminAddress('user@example.com')).toBe(false)
    expect(isAdminAddress(undefined)).toBe(false)
  })
})
