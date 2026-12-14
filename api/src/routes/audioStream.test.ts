import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PassThrough } from 'stream'

vi.hoisted(() => {
  process.env.AZURE_ALIAS_PEPPER = 'test-pepper-value'
})

const { getTrackById, getTrackBlobInfo, getTrackBlobStream } = vi.hoisted(() => ({
  getTrackById: vi.fn(),
  getTrackBlobInfo: vi.fn(),
  getTrackBlobStream: vi.fn(),
}))

vi.mock('../services/library.js', () => ({ getTrackById }))
vi.mock('../services/blobStorage.js', () => ({ getTrackBlobInfo, getTrackBlobStream }))

import router from './audioStream.js'
import { signStreamParams } from '../services/streamUrls.js'

const ALIAS = 'kfhcgskz41vv'
const TRACK_ID = 't_01ARZ3NDEKTSV4RRFFQ69G5FAV'
const SIZE = 1000

interface MockResponse extends PassThrough {
  statusCode: number
  headers: Record<string, unknown>
  body?: unknown
  status(code: number): MockResponse
  setHeader(name: string, value: unknown): MockResponse
  json(payload: unknown): MockResponse
}

function makeResponse(): MockResponse {
  const res = new PassThrough() as MockResponse
  res.statusCode = 200
  res.headers = {}
  res.status = (code: number) => {
    res.statusCode = code
    return res
  }
  res.setHeader = (name: string, value: unknown) => {
    res.headers[name.toLowerCase()] = value
    return res
  }
  res.json = (payload: unknown) => {
    res.body = payload
    res.end()
    return res
  }
  return res
}

function makeRequest(expires: number, signature: string, range?: string) {
  // The router matches on the url and fills in params itself, so the mock
  // supplies the url and the query and nothing else.
  return {
    url: `/${ALIAS}/${TRACK_ID}/stream`,
    method: 'GET',
    query: { exp: String(expires), sig: signature },
    headers: range ? { range } : {},
  } as never
}

async function callRoute(req: unknown) {
  const res = makeResponse()
  await router.handle(req, res, () => undefined)
  return res
}

beforeEach(() => {
  getTrackById.mockReset()
  getTrackBlobInfo.mockReset()
  getTrackBlobStream.mockReset()

  getTrackById.mockResolvedValue({ id: TRACK_ID, path: `tracks/${TRACK_ID}/audio` })
  getTrackBlobInfo.mockResolvedValue({ contentType: 'audio/mpeg', contentLength: SIZE })
  getTrackBlobStream.mockImplementation(async () => {
    const stream = new PassThrough()
    stream.end(Buffer.alloc(SIZE))
    return stream
  })
})

describe('GET /api/audio/:alias/:trackId/stream', () => {
  it('refuses a link whose signature does not match', async () => {
    const { expires } = signStreamParams(ALIAS, TRACK_ID, 3600)

    const res = await callRoute(makeRequest(expires, 'not-a-valid-signature'))

    expect(res.statusCode).toBe(403)
    expect(getTrackById).not.toHaveBeenCalled()
  })

  it('refuses a link whose signature was made for another alias', async () => {
    const { expires, signature } = signStreamParams('fmmwdncezhak', TRACK_ID, 3600)

    const res = await callRoute(makeRequest(expires, signature))

    expect(res.statusCode).toBe(403)
  })

  it('serves the whole track when no range is asked for', async () => {
    const { expires, signature } = signStreamParams(ALIAS, TRACK_ID, 3600)

    const res = await callRoute(makeRequest(expires, signature))

    expect(res.statusCode).toBe(200)
    expect(res.headers['content-length']).toBe(SIZE)
    expect(res.headers['content-type']).toBe('audio/mpeg')
    expect(res.headers['accept-ranges']).toBe('bytes')
    expect(getTrackBlobStream).toHaveBeenCalledWith(ALIAS, `tracks/${TRACK_ID}/audio`, 0, undefined)
  })

  it('serves part of the track when a range is asked for', async () => {
    const { expires, signature } = signStreamParams(ALIAS, TRACK_ID, 3600)

    const res = await callRoute(makeRequest(expires, signature, 'bytes=100-199'))

    expect(res.statusCode).toBe(206)
    expect(res.headers['content-range']).toBe(`bytes 100-199/${SIZE}`)
    expect(res.headers['content-length']).toBe(100)
    expect(getTrackBlobStream).toHaveBeenCalledWith(ALIAS, `tracks/${TRACK_ID}/audio`, 100, 100)
  })

  it('serves an open-ended range to the end of the track', async () => {
    const { expires, signature } = signStreamParams(ALIAS, TRACK_ID, 3600)

    const res = await callRoute(makeRequest(expires, signature, 'bytes=500-'))

    expect(res.statusCode).toBe(206)
    expect(res.headers['content-range']).toBe(`bytes 500-999/${SIZE}`)
    expect(res.headers['content-length']).toBe(500)
  })

  it('clamps a range that runs past the end of the track', async () => {
    const { expires, signature } = signStreamParams(ALIAS, TRACK_ID, 3600)

    const res = await callRoute(makeRequest(expires, signature, 'bytes=900-99999'))

    expect(res.statusCode).toBe(206)
    expect(res.headers['content-range']).toBe(`bytes 900-999/${SIZE}`)
  })

  it('refuses a range that starts past the end of the track', async () => {
    const { expires, signature } = signStreamParams(ALIAS, TRACK_ID, 3600)

    const res = await callRoute(makeRequest(expires, signature, 'bytes=5000-6000'))

    expect(res.statusCode).toBe(416)
    expect(res.headers['content-range']).toBe(`bytes */${SIZE}`)
  })

  it('refuses a range it cannot make sense of', async () => {
    const { expires, signature } = signStreamParams(ALIAS, TRACK_ID, 3600)

    const res = await callRoute(makeRequest(expires, signature, 'items=0-10'))

    expect(res.statusCode).toBe(416)
  })

  it('answers 404 for a track that is not in the library', async () => {
    getTrackById.mockResolvedValue(null)
    const { expires, signature } = signStreamParams(ALIAS, TRACK_ID, 3600)

    const res = await callRoute(makeRequest(expires, signature))

    expect(res.statusCode).toBe(404)
  })
})
