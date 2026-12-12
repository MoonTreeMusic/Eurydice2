import { Router, Request, Response } from 'express'
import {
  getAllTracks,
  scanFolder,
  deleteTrack,
  getSetting,
  setSetting,
} from '../services/library.js'
import { userKey } from '../middleware/keys.js'
import { rateLimit } from 'express-rate-limit'

const router = Router()

// Scanning uploads files and runs ffprobe on the server, so it gets a tight
// budget of its own.
const scanLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  keyGenerator: userKey,
  handler: (_req: Request, res: Response) => {
    res.status(429).json({
      error: 'TooManyRequests',
      message: 'Scan limit reached. Please try again later.',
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

router.post('/scan', scanLimiter, async (req: Request, res: Response) => {
  try {
    const alias = req.user!.alias
    const userAccessToken = req.user!.accessToken
    const { files } = req.body

    if (!Array.isArray(files) || files.length === 0) {
      res.status(400).json({
        error: 'BadRequest',
        message: 'files array is required',
        statusCode: 400,
      })
      return
    }

    const validatedFiles = files.map((f: { filename: string; data: string }) => ({
      filename: f.filename,
      data: Buffer.from(f.data, 'base64'),
    }))

    const result = await scanFolder(alias, userAccessToken, validatedFiles)

    // Every file failed: that is a failure, not an empty library. Answering
    // 200 with zero tracks left the user with no way to tell the difference.
    if (result.count === 0 && result.errors.length > 0) {
      res.status(500).json({
        error: 'ScanFailed',
        message: `No tracks could be added: ${result.errors.join('; ')}`,
        statusCode: 500,
      })
      return
    }

    res.json(result)
  } catch (error) {
    console.error('Error scanning folder:', error)
    res.status(500).json({
      error: 'InternalServerError',
      message: 'Failed to scan folder',
      statusCode: 500,
    })
  }
})

router.delete('/tracks/:id', async (req: Request, res: Response) => {
  try {
    const alias = req.user!.alias
    const userAccessToken = req.user!.accessToken
    const trackId = parseInt(String(req.params.id), 10)

    if (isNaN(trackId)) {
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
