import { describe, it, expect, vi, beforeEach } from 'vitest'
import { apiClient, ApiError } from './client'

function makeResponse(status, body) {
  return {
    status,
    ok: status >= 200 && status < 300,
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
    json: async () => body,
  }
}

function makeAuth(overrides = {}) {
  return {
    initialize: vi.fn(async () => false),
    signIn: vi.fn(async () => true),
    signOut: vi.fn(async () => undefined),
    getToken: vi.fn(async () => 'test-token'),
    getAccount: vi.fn(() => null),
    ...overrides,
  }
}

beforeEach(() => {
  global.fetch = vi.fn()
  apiClient.accessToken = 'test-token'
  apiClient.auth = makeAuth()
})

describe('authenticated fetch', () => {
  it('sends the bearer token and returns the parsed body', async () => {
    global.fetch.mockResolvedValue(makeResponse(200, { alias: 'abc' }))

    const result = await apiClient.fetch('/api/me')

    expect(result).toEqual({ alias: 'abc' })
    const [, options] = global.fetch.mock.calls[0]
    expect(options.headers.Authorization).toBe('Bearer test-token')
  })

  it('throws a typed ApiError carrying AccountNotAllowed', async () => {
    global.fetch.mockResolvedValue(
      makeResponse(403, {
        error: 'AccountNotAllowed',
        message: 'This account has not been approved for Eurydice yet.',
        statusCode: 403,
      })
    )

    const error = await apiClient.fetch('/api/me').catch((e) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect(error.code).toBe('AccountNotAllowed')
    expect(error.status).toBe(403)
  })

  it('falls back to a status message when the body is not JSON', async () => {
    global.fetch.mockResolvedValue({
      status: 500,
      ok: false,
      text: async () => 'upstream exploded',
      json: async () => ({}),
    })

    const error = await apiClient.fetch('/api/me').catch((e) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect(error.code).toBe('')
    expect(error.message).toBe('upstream exploded')
  })
})

describe('logout', () => {
  it('clears the token and the account', async () => {
    apiClient.accessToken = 'test-token'
    apiClient.account = { username: 'someone' }

    await apiClient.logout()

    expect(apiClient.accessToken).toBeNull()
    expect(apiClient.account).toBeNull()
  })

  it('signs out through the sign-in implementation', async () => {
    const auth = makeAuth()
    apiClient.auth = auth

    await apiClient.logout()

    expect(auth.signOut).toHaveBeenCalledWith()
  })

  it('does not throw when there is no sign-in implementation', async () => {
    apiClient.auth = null
    await expect(apiClient.logout()).resolves.toBeUndefined()
  })
})

describe('the sign-in implementation', () => {
  it('is injected rather than assumed', async () => {
    const auth = makeAuth({
      initialize: vi.fn(async () => true),
      getToken: vi.fn(async () => 'fresh-token'),
      getAccount: vi.fn(() => ({ username: 'someone' })),
    })
    apiClient.auth = auth
    apiClient.accessToken = null

    await apiClient.initialize()

    expect(auth.initialize).toHaveBeenCalledWith()
    expect(apiClient.accessToken).toBe('fresh-token')
    expect(apiClient.account).toEqual({ username: 'someone' })
  })

  it('does not ask for a token when there is no session to restore', async () => {
    const auth = makeAuth({ initialize: vi.fn(async () => false) })
    apiClient.auth = auth
    apiClient.accessToken = null

    await apiClient.initialize()

    expect(auth.getToken).not.toHaveBeenCalled()
    expect(apiClient.accessToken).toBeNull()
  })

  it('refuses to work without one', async () => {
    apiClient.auth = null
    await expect(apiClient.initialize()).rejects.toThrow(/configure/)
  })
})

describe('unauthenticated fetch', () => {
  it('sends no Authorization header', async () => {
    global.fetch.mockResolvedValue(makeResponse(201, { id: 'req-1', status: 'pending' }))

    const result = await apiClient.requestAccess('user@example.com', 'note')

    expect(result).toEqual({ id: 'req-1', status: 'pending' })
    const [, options] = global.fetch.mock.calls[0]
    expect(options.headers.Authorization).toBeUndefined()

    const body = JSON.parse(options.body)
    expect(body).toEqual({ email: 'user@example.com', note: 'note' })
  })

  it('never acquires a token, so it works before sign-in', async () => {
    apiClient.accessToken = null
    global.fetch.mockResolvedValue(makeResponse(200, { id: 'req-1', status: 'approved' }))

    await apiClient.getAccessRequestStatus('req-1')

    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it('throws a typed ApiError on a rate limit', async () => {
    global.fetch.mockResolvedValue(
      makeResponse(429, { error: 'TooManyRequests', message: 'Too many access requests.', statusCode: 429 })
    )

    const error = await apiClient.requestAccess('user@example.com', '').catch((e) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(429)
    expect(error.message).toBe('Too many access requests.')
  })
})

describe('uploadTrack', () => {
  it('sends the file as a raw body rather than a base64 copy', async () => {
    global.fetch.mockResolvedValue(
      makeResponse(201, { track: { id: 't_01ARZ3NDEKTSV4RRFFQ69G5FAV' }, metadataFound: true })
    )
    const file = new File([new Uint8Array([1, 2, 3])], 'song.mp3')

    const result = await apiClient.uploadTrack(file)

    expect(result.metadataFound).toBe(true)

    const [url, options] = global.fetch.mock.calls[0]
    expect(url).toContain('/api/library/tracks?')
    expect(url).toContain('filename=song.mp3')
    expect(options.method).toBe('PUT')
    expect(options.headers['Content-Type']).toBe('application/octet-stream')
    expect(options.body).toBe(file)
  })

  it('escapes a filename that needs it', async () => {
    global.fetch.mockResolvedValue(makeResponse(201, { track: {}, metadataFound: true }))
    const file = new File([new Uint8Array([1])], 'a b&c.mp3')

    await apiClient.uploadTrack(file)

    const [url] = global.fetch.mock.calls[0]
    expect(url).toContain('filename=a+b%26c.mp3')
  })

  it('takes the bytes from a file that carries them, as a phone sends them', async () => {
    global.fetch.mockResolvedValue(makeResponse(201, { track: {}, metadataFound: true }))
    const bytes = new Uint8Array([1, 2, 3])

    await apiClient.uploadTrack({ name: 'song.mp3', body: bytes })

    const [url, options] = global.fetch.mock.calls[0]
    expect(url).toContain('filename=song.mp3')
    expect(options.body).toBe(bytes)
  })
})
