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

function makeRequest() {
  return { headers: { authorization: 'Bearer token' }, path: '/api/me' } as never
}

function respondWith(payload: Record<string, unknown>) {
  verifyMock.mockImplementation((_token, _key, _options, callback) => {
    callback(null, payload)
  })
}

describe('distinguishing a user token from an application token', () => {
  beforeEach(() => {
    verifyMock.mockReset()
  })

  it('accepts a v2.0 user token that carries appid', () => {
    // v2.0 puts appid on user tokens too - it names the client application,
    // not the subject. Rejecting on appid would refuse every real user.
    respondWith({
      oid: USER_OID,
      sub: USER_OID,
      idtyp: 'user',
      appid: '890f0c0b-2ea3-42cd-9cca-4700a4b5f896',
      azp: '890f0c0b-2ea3-42cd-9cca-4700a4b5f896',
      preferred_username: 'user@example.com',
    })
    const res = makeResponse()
    const next = vi.fn()

    authMiddleware(makeRequest(), res as never, next)

    expect(res.statusCode).toBe(0)
    expect(next).toHaveBeenCalledTimes(1)
  })

  it('accepts a v1.0 user token that carries appid', () => {
    respondWith({
      oid: USER_OID,
      appid: '890f0c0b-2ea3-42cd-9cca-4700a4b5f896',
      upn: 'user@example.com',
    })
    const res = makeResponse()
    const next = vi.fn()

    authMiddleware(makeRequest(), res as never, next)

    expect(res.statusCode).toBe(0)
    expect(next).toHaveBeenCalledTimes(1)
  })

  it('rejects a v2.0 application token', () => {
    respondWith({ idtyp: 'app', appid: '890f0c0b-2ea3-42cd-9cca-4700a4b5f896', sub: 'app-object-id' })
    const res = makeResponse()
    const next = vi.fn()

    authMiddleware(makeRequest(), res as never, next)

    expect(res.statusCode).toBe(401)
    expect(res.body?.message).toMatch(/Application tokens are not accepted/)
    expect(next).not.toHaveBeenCalled()
  })

  it('rejects a v1.0 application token, which has sub but no oid', () => {
    // A v1.0 application token has no oid, and its sub is the application's
    // own object id. Falling back to sub would map it onto a storage namespace.
    respondWith({ appid: '890f0c0b-2ea3-42cd-9cca-4700a4b5f896', sub: 'app-object-id' })
    const res = makeResponse()
    const next = vi.fn()

    authMiddleware(makeRequest(), res as never, next)

    expect(res.statusCode).toBe(401)
    expect(next).not.toHaveBeenCalled()
  })
})
