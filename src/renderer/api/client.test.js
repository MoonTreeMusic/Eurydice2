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

beforeEach(() => {
  global.fetch = vi.fn()
  apiClient.accessToken = 'test-token'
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
    const clearCache = vi.fn()
    apiClient.accessToken = 'test-token'
    apiClient.account = { username: 'someone' }
    apiClient.msalInstance = { clearCache, setActiveAccount: vi.fn() }

    await apiClient.logout()

    expect(apiClient.accessToken).toBeNull()
    expect(apiClient.account).toBeNull()
  })

  it('clears the whole cache, not just one account', async () => {
    // Clearing a single account leaves the account entry in the cache, and the
    // app then signs itself straight back in on the next start.
    const clearCache = vi.fn()
    const setActiveAccount = vi.fn()
    apiClient.msalInstance = { clearCache, setActiveAccount }

    await apiClient.logout()

    expect(clearCache).toHaveBeenCalledWith()
    expect(setActiveAccount).toHaveBeenCalledWith(null)
  })

  it('does not throw when there is no MSAL instance', async () => {
    apiClient.msalInstance = null
    await expect(apiClient.logout()).resolves.toBeUndefined()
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
})
