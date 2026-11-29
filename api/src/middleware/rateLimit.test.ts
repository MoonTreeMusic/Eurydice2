import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createRateLimiter, clientKey, userKey, resetRateLimits } from './rateLimit.js'

interface MockResponse {
  statusCode: number
  body: { error?: string; message?: string } | null
  headers: Record<string, string>
  status(code: number): MockResponse
  json(payload: unknown): MockResponse
  setHeader(name: string, value: string): void
}

function makeResponse(): MockResponse {
  const res: MockResponse = {
    statusCode: 0,
    body: null,
    headers: {},
    status(code: number) {
      res.statusCode = code
      return res
    },
    json(payload: unknown) {
      res.body = payload as MockResponse['body']
      return res
    },
    setHeader(name: string, value: string) {
      res.headers[name] = value
    },
  }
  return res
}

function makeRequest(ip = '10.0.0.1', alias?: string) {
  return {
    ip,
    path: '/api/library/tracks',
    user: alias ? { alias } : undefined,
  } as never
}

describe('createRateLimiter', () => {
  beforeEach(() => {
    resetRateLimits()
  })

  it('allows requests up to the limit', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 3, name: 'test-allow' })
    const next = vi.fn()

    for (let i = 0; i < 3; i++) {
      limiter(makeRequest(), makeResponse() as never, next)
    }

    expect(next).toHaveBeenCalledTimes(3)
  })

  it('rejects requests over the limit with 429', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 2, name: 'test-deny' })
    const next = vi.fn()

    limiter(makeRequest(), makeResponse() as never, next)
    limiter(makeRequest(), makeResponse() as never, next)

    const res = makeResponse()
    limiter(makeRequest(), res as never, next)

    expect(next).toHaveBeenCalledTimes(2)
    expect(res.statusCode).toBe(429)
    expect(res.body?.error).toBe('TooManyRequests')
    expect(res.headers['Retry-After']).toBeDefined()
  })

  it('reports the remaining allowance in headers', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 5, name: 'test-headers' })

    const res = makeResponse()
    limiter(makeRequest(), res as never, vi.fn())

    expect(res.headers['X-RateLimit-Limit']).toBe('5')
    expect(res.headers['X-RateLimit-Remaining']).toBe('4')
    expect(res.headers['X-RateLimit-Reset']).toBeDefined()
  })

  it('counts each caller separately', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 1, name: 'test-separate' })
    const next = vi.fn()

    limiter(makeRequest('10.0.0.1'), makeResponse() as never, next)
    limiter(makeRequest('10.0.0.2'), makeResponse() as never, next)

    expect(next).toHaveBeenCalledTimes(2)
  })

  it('starts a fresh window once the old one expires', () => {
    const limiter = createRateLimiter({ windowMs: 1, max: 1, name: 'test-window' })
    const next = vi.fn()

    limiter(makeRequest(), makeResponse() as never, next)
    limiter(makeRequest(), makeResponse() as never, next)
    expect(next).toHaveBeenCalledTimes(1)

    return new Promise((resolve) => {
      setTimeout(() => {
        limiter(makeRequest(), makeResponse() as never, next)
        expect(next).toHaveBeenCalledTimes(2)
        resolve(undefined)
      }, 10)
    })
  })
})

describe('key generators', () => {
  it('keys on the client IP by default', () => {
    expect(clientKey(makeRequest('10.0.0.9') as never)).toBe('10.0.0.9')
  })

  it('keys on the authenticated alias when there is one', () => {
    expect(userKey(makeRequest('10.0.0.9', 'abc123def456') as never)).toBe('abc123def456')
  })

  it('falls back to the IP when there is no user', () => {
    expect(userKey(makeRequest('10.0.0.9') as never)).toBe('10.0.0.9')
  })
})
