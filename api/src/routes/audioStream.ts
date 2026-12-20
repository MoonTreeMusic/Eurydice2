import { Router, Request, Response } from 'express'
import { getTrackById } from '../services/library.js'
import { getTrackBlobInfo, getTrackBlobStream } from '../services/blobStorage.js'
import { isTrackId } from '../services/ulid.js'
import { verifyStreamSignature } from '../services/streamUrls.js'
import { getUsage, recordUsage, pruneUsage } from '../services/usage.js'
import { config } from '../config/index.js'

const router = Router()

const HOUR_MS = 60 * 60 * 1000

interface ByteRange {
  start: number
  end: number
  length: number
}

/**
 * Parses a Range header against the size of the blob.
 *
 * Returns null when there is no range, so the whole blob is served, and
 * 'invalid' when the range cannot be served.
 */
function parseRange(header: string | undefined, totalSize: number): ByteRange | null | 'invalid' {
  if (!header) return null

  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!match) return 'invalid'

  const [, startRaw, endRaw] = match
  if (startRaw === '' && endRaw === '') return 'invalid'

  let start: number
  let end: number

  if (startRaw === '') {
    // A suffix range: the last N bytes.
    const suffix = parseInt(endRaw, 10)
    if (suffix <= 0) return 'invalid'
    start = Math.max(0, totalSize - suffix)
    end = totalSize - 1
  } else {
    start = parseInt(startRaw, 10)
    end = endRaw === '' ? totalSize - 1 : parseInt(endRaw, 10)
  }

  if (start >= totalSize || end < start) return 'invalid'
  if (end > totalSize - 1) end = totalSize - 1

  return { start, end, length: end - start + 1 }
}

/**
 * Streams a track's audio.
 *
 * The URL carries its own authority, so the browser can hand it to an audio
 * element without an Authorization header. The signature covers the alias, the
 * track and the expiry, so the URL cannot be widened to another track.
 */
router.get('/:alias/:trackId/stream', async (req: Request, res: Response) => {
  const alias = String(req.params.alias)
  const trackId = String(req.params.trackId)
  const expires = Number(req.query.exp)
  const signature = String(req.query.sig ?? '')

  if (!isTrackId(trackId) || !verifyStreamSignature(alias, trackId, expires, signature)) {
    res.status(403).json({
      error: 'Forbidden',
      message: 'This stream link is not valid',
      statusCode: 403,
    })
    return
  }

  try {
    const track = await getTrackById(alias, '', trackId)

    if (!track) {
      res.status(404).json({
        error: 'NotFound',
        message: 'Track not found',
        statusCode: 404,
      })
      return
    }

    const { contentType, contentLength } = await getTrackBlobInfo(alias, track.path)
    const range = parseRange(req.headers.range, contentLength)

    if (range === 'invalid') {
      res.status(416).setHeader('Content-Range', `bytes */${contentLength}`).json({
        error: 'RangeNotSatisfiable',
        message: 'The requested range cannot be served',
        statusCode: 416,
      })
      return
    }

    // What this stream costs is counted before it is served. The signature
    // has been verified by now, so the alias it covers is the user's and not
    // something the caller chose.
    const usage = getUsage(alias, HOUR_MS)
    const bytes = range ? range.length : contentLength
    const requestLimit = config.limits.streamRequestsPerHourPerUser
    const byteLimit = config.limits.streamBytesPerHourPerUser

    if (usage.requests + 1 > requestLimit) {
      res.status(429).json({
        error: 'TooManyRequests',
        message:
          `This account has made ${usage.requests} stream requests in the last ` +
          `hour; the limit is ${requestLimit}`,
        statusCode: 429,
      })
      return
    }

    if (byteLimit > 0 && usage.bytes + bytes > byteLimit) {
      res.status(429).json({
        error: 'TooManyRequests',
        message:
          `This account has streamed ${usage.bytes} bytes in the last hour; ` +
          `the limit is ${byteLimit}`,
        statusCode: 429,
      })
      return
    }

    // The address is the second bound: one place cannot pull more than this
    // in an hour, however many accounts it holds.
    const addressUsage = getUsage(`address:${req.ip}`, HOUR_MS)
    const addressByteLimit = config.limits.streamBytesPerHourPerAddress

    if (
      addressByteLimit > 0 &&
      addressUsage.bytes + bytes > addressByteLimit
    ) {
      res.status(429).json({
        error: 'TooManyRequests',
        message:
          `This address has streamed ${addressUsage.bytes} bytes in the last ` +
          `hour; the limit is ${addressByteLimit}`,
        statusCode: 429,
      })
      return
    }

    recordUsage(alias, HOUR_MS, { requests: 1, bytes })
    recordUsage(`address:${req.ip}`, HOUR_MS, { bytes })
    pruneUsage(HOUR_MS)

    res.setHeader('Content-Type', contentType)
    res.setHeader('Accept-Ranges', 'bytes')
    res.setHeader('Cache-Control', 'private, no-store')

    if (!range) {
      res.status(200).setHeader('Content-Length', contentLength)
    } else {
      res.status(206).setHeader('Content-Range', `bytes ${range.start}-${range.end}/${contentLength}`)
      res.setHeader('Content-Length', range.length)
    }

    const stream = await getTrackBlobStream(alias, track.path, range ? range.start : 0, range ? range.length : undefined)

    stream.on('error', (error: Error) => {
      console.error('Error streaming track:', error)
      res.destroy()
    })

    stream.pipe(res)
  } catch (error) {
    console.error('Error streaming track:', error)
    if (!res.headersSent) {
      res.status(500).json({
        error: 'InternalServerError',
        message: 'Failed to stream the track',
        statusCode: 500,
      })
    } else {
      res.destroy()
    }
  }
})

export default router
