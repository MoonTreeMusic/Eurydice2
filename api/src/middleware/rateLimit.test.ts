import { describe, it, expect } from 'vitest'
import { rateLimit } from 'express-rate-limit'
import { userKey } from './keys.js'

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

function makeRequest(alias?: string, ip = '10.0.0.1') {
  return {
    ip,
    path: '/api/library/tracks',
    headers: {},
    // express-rate-limit reads the trust proxy setting from the app.
    app: { get: () => 1 },
    user: alias ? { alias } : undefined,
  } as never
}

const tooManyRequests = (_req: unknown, res: MockResponse) => {
  res.status(429).json({
    error: 'TooManyRequests',
    message: 'Too many requests. Please try again later.',
    statusCode: 429,
  })
}

function makeLimiter(limit: number) {
  return rateLimit({
    windowMs: 60_000,
    limit,
    keyGenerator: userKey,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: tooManyRequests as never,
  })
}

describe('rate limiting', () => {
  it('allows requests up to the limit and rejects the rest with 429', async () => {
    const limiter = makeLimiter(3)
    const allowed: MockResponse[] = []

    for (let i = 0; i < 3; i++) {
      const res = makeResponse()
      await limiter(makeRequest('alias-aaa'), res as never, () => undefined)
      allowed.push(res)
    }

    expect(allowed.every((res) => res.statusCode === 0)).toBe(true)
    expect(allowed[0].headers['RateLimit-Policy']).toBe('3;w=60')
    expect(allowed[0].headers['RateLimit']).toContain('limit=3')
    expect(allowed[0].headers['RateLimit']).toContain('remaining=2')

    const blocked = makeResponse()
    await limiter(makeRequest('alias-aaa'), blocked as never, () => undefined)

    expect(blocked.statusCode).toBe(429)
    expect(blocked.body?.error).toBe('TooManyRequests')
  })

  it('counts each user separately', async () => {
    const limiter = makeLimiter(1)

    const first = makeResponse()
    await limiter(makeRequest('alias-aaa'), first as never, () => undefined)
    expect(first.statusCode).toBe(0)

    const other = makeResponse()
    await limiter(makeRequest('alias-bbb'), other as never, () => undefined)
    expect(other.statusCode).toBe(0)

    const repeated = makeResponse()
    await limiter(makeRequest('alias-aaa'), repeated as never, () => undefined)
    expect(repeated.statusCode).toBe(429)
  })
})
