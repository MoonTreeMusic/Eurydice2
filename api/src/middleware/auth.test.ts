import { describe, it, expect, vi, beforeEach } from 'vitest'

const { verifyMock } = vi.hoisted(() => ({ verifyMock: vi.fn() }))

vi.hoisted(() => {
  process.env.AZURE_ALIAS_PEPPER = 'test-pepper-value'
})

vi.mock('jsonwebtoken', () => ({
  default: { verify: verifyMock },
}))

import { authMiddleware } from './auth.js'

const USER_OID = '11111111-1111-4111-8111-111111111111'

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

function makeRequest(headers: Record<string, string> = {}) {
  return { headers, path: '/api/library/tracks' } as never
}

function userPayload(overrides: Record<string, unknown> = {}) {
  return {
    oid: USER_OID,
    sub: USER_OID,
    name: 'Test User',
    upn: 'test@example.com',
    ...overrides,
  }
}

describe('authMiddleware', () => {
  beforeEach(() => {
    verifyMock.mockReset()
  })

  it('rejects a request with no authorization header', () => {
    const res = makeResponse()
    const next = vi.fn()

    authMiddleware(makeRequest(), res as never, next)

    expect(res.statusCode).toBe(401)
    expect(next).not.toHaveBeenCalled()
    expect(verifyMock).not.toHaveBeenCalled()
  })

  it('rejects a request with a malformed authorization header', () => {
    const res = makeResponse()
    const next = vi.fn()

    authMiddleware(makeRequest({ authorization: 'Basic abc' }), res as never, next)

    expect(res.statusCode).toBe(401)
    expect(next).not.toHaveBeenCalled()
  })

  it('rejects an invalid token', () => {
    verifyMock.mockImplementation((_token, _key, _options, callback) => {
      callback(new Error('jwt expired'), null)
    })
    const res = makeResponse()
    const next = vi.fn()

    authMiddleware(makeRequest({ authorization: 'Bearer token' }), res as never, next)

    expect(res.statusCode).toBe(401)
    expect(next).not.toHaveBeenCalled()
  })

  it('rejects application tokens', () => {
    verifyMock.mockImplementation((_token, _key, _options, callback) => {
      callback(null, userPayload({ appid: 'app-id-1234', idtyp: 'app' }))
    })
    const res = makeResponse()
    const next = vi.fn()

    authMiddleware(makeRequest({ authorization: 'Bearer token' }), res as never, next)

    expect(res.statusCode).toBe(401)
    expect(res.body?.message).toMatch(/Application tokens/)
    expect(next).not.toHaveBeenCalled()
  })

  it('rejects a token that identifies no user', () => {
    verifyMock.mockImplementation((_token, _key, _options, callback) => {
      callback(null, { sub: undefined, oid: undefined })
    })
    const res = makeResponse()
    const next = vi.fn()

    authMiddleware(makeRequest({ authorization: 'Bearer token' }), res as never, next)

    expect(res.statusCode).toBe(401)
    expect(next).not.toHaveBeenCalled()
  })

  it('attaches an alias for a user token', () => {
    verifyMock.mockImplementation((_token, _key, _options, callback) => {
      callback(null, userPayload())
    })
    const res = makeResponse()
    const next = vi.fn()
    const req = makeRequest({ authorization: 'Bearer token' })

    authMiddleware(req, res as never, next)

    expect(next).toHaveBeenCalledTimes(1)
    const user = (req as unknown as { user: { alias: string; name?: string } }).user
    expect(user.alias).toMatch(/^[0-9a-hjkmnp-tv-z]{12}$/)
    expect(user.name).toBe('Test User')
  })

  it('never exposes the raw object id on the request', () => {
    verifyMock.mockImplementation((_token, _key, _options, callback) => {
      callback(null, userPayload())
    })
    const res = makeResponse()
    const next = vi.fn()
    const req = makeRequest({ authorization: 'Bearer token' })

    authMiddleware(req, res as never, next)

    const user = (req as unknown as { user: object }).user
    const serialized = JSON.stringify(user)
    expect(serialized).not.toContain(USER_OID)
    expect(Object.keys(user)).not.toContain('oid')
    expect(Object.keys(user)).not.toContain('sub')
  })
})
