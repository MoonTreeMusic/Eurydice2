import { Router, Request, Response } from 'express'
import express from 'express'
import {
  getAllTracks,
  uploadTrack,
  deleteTrack,
  getSetting,
  setSetting,
  StorageQuotaExceededError,
} from '../services/library.js'
import { fileExtension, sanitizeDisplayFilename } from '../services/filenames.js'
import { isTrackId } from '../services/ulid.js'
import { config } from '../config/index.js'
import { userKey } from '../middleware/keys.js'
import { rateLimit } from 'express-rate-limit'

const router = Router()

// Uploading runs ffprobe on the server and writes to storage, so it gets a
// budget of its own.
const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 120,
  keyGenerator: userKey,
  handler: (_req: Request, res: Response) => {
    res.status(429).json({
      error: 'TooManyRequests',
      message: 'Upload limit reached. Please try again later.',
      statusCode: 429,
    })
  },
})

router.get('/tracks', async (req: Request, res: Response) => {
  try {
    const alias = req.user!.alias
    const userAccessToken = req.user!.accessToken
    const tracks = await getAllTracks(alias, userAccessToken)
    res.json({ tracks })
  } catch (error) {
    console.error('Error getting tracks:', error)
    res.status(500).json({
      error: 'InternalServerError',
      message: 'Failed to get tracks',
      statusCode: 500,
    })
  }
})

/**
 * Stores one uploaded file as a track.
 *
 * The body is the raw bytes of the file. The filename travels in the query
 * string, because a body sent as raw bytes carries no name of its own, and it
 * is only ever used as metadata — the blob path is built from the track id.
 */
router.put(
  '/tracks',
  uploadLimiter,
  express.raw({ type: 'application/octet-stream', limit: config.upload.maxBytes }),
  async (req: Request, res: Response) => {
    try {
      const alias = req.user!.alias
      const userAccessToken = req.user!.accessToken

      const originalFilename = sanitizeDisplayFilename(String(req.query.filename ?? ''))
      const mimeType = config.upload.mimeTypes[fileExtension(originalFilename)]

      if (!mimeType) {
        res.status(400).json({
          error: 'BadRequest',
          message: `Unsupported file type. Allowed: ${Object.keys(config.upload.mimeTypes).join(', ')}`,
          statusCode: 400,
        })
        return
      }

      // The body is whatever the parser made of the request, so it is checked
      // rather than assumed. A repeated query parameter arrives as an array,
      // and the parser only produces a Buffer for the content type it was
      // asked for. Neither is something that can be uploaded.
      const body: unknown = req.body
      const isUploadable = typeof body === 'object' && body !== null && Buffer.isBuffer(body)

      if (!isUploadable) {
        res.status(400).json({
          error: 'BadRequest',
          message: 'No file content was received',
          statusCode: 400,
        })
        return
      }

      const data = body

      if (data.length === 0) {
        res.status(400).json({
          error: 'BadRequest',
          message: 'No file content was received',
          statusCode: 400,
        })
        return
      }

      if (data.length > config.upload.maxBytes) {
        res.status(413).json({
          error: 'PayloadTooLarge',
          message: `The file is ${data.length} bytes; the limit is ${config.upload.maxBytes}`,
          statusCode: 413,
        })
        return
      }

      const { track, metadataFound } = await uploadTrack(
        alias,
        userAccessToken,
        originalFilename,
        mimeType,
        data
      )

      res.status(201).json({ track, metadataFound })
    } catch (error) {
      if (error instanceof StorageQuotaExceededError) {
        res.status(413).json({
          error: 'StorageQuotaExceeded',
          message:
            `The library holds ${error.storedBytes} bytes and the limit is ` +
            `${error.quotaBytes}. Delete something, or ask for more room.`,
          statusCode: 413,
        })
        return
      }

      console.error('Error uploading track:', error)
      res.status(500).json({
        error: 'InternalServerError',
        message: 'Failed to upload the track',
        statusCode: 500,
      })
    }
  }
)

router.delete('/tracks/:id', async (req: Request, res: Response) => {
  try {
    const alias = req.user!.alias
    const userAccessToken = req.user!.accessToken
    const trackId = String(req.params.id)

    if (!isTrackId(trackId)) {
      res.status(400).json({
        error: 'BadRequest',
        message: 'Invalid track ID',
        statusCode: 400,
      })
      return
    }

    const result = await deleteTrack(alias, userAccessToken, trackId)
    res.json(result)
  } catch (error) {
    console.error('Error deleting track:', error)
    res.status(500).json({
      error: 'InternalServerError',
      message: 'Failed to delete track',
      statusCode: 500,
    })
  }
})

router.get('/settings/:key', async (req: Request, res: Response) => {
  try {
    const alias = req.user!.alias
    const userAccessToken = req.user!.accessToken
    const key = String(req.params.key)
    const value = await getSetting(alias, userAccessToken, key)
    res.json({ key, value })
  } catch (error) {
    console.error('Error getting setting:', error)
    res.status(500).json({
      error: 'InternalServerError',
      message: 'Failed to get setting',
      statusCode: 500,
    })
  }
})

router.put('/settings/:key', async (req: Request, res: Response) => {
  try {
    const alias = req.user!.alias
    const userAccessToken = req.user!.accessToken
    const key = String(req.params.key)
    const { value } = req.body

    const result = await setSetting(alias, userAccessToken, key, value)
    res.json(result)
  } catch (error) {
    console.error('Error setting setting:', error)
    res.status(500).json({
      error: 'InternalServerError',
      message: 'Failed to set setting',
      statusCode: 500,
    })
  }
})

export default router
