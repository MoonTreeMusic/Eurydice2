import { Router, Request, Response } from 'express'
import { getTrackById } from '../services/library.js'
import { isTrackId } from '../services/ulid.js'
import { signStreamParams } from '../services/streamUrls.js'
import { config } from '../config/index.js'

const router = Router()

/**
 * Issues a URL the browser can play a track from.
 *
 * The URL is signed by the API and names the user, so it carries its own
 * authority and needs no Authorization header — which is what lets it be
 * assigned straight to an audio element.
 */
router.get('/:trackId/url', async (req: Request, res: Response) => {
  try {
    const alias = req.user!.alias
    const userAccessToken = req.user!.accessToken
    const trackId = String(req.params.trackId)

    if (!isTrackId(trackId)) {
      res.status(400).json({
        error: 'BadRequest',
        message: 'Invalid track ID',
        statusCode: 400,
      })
      return
    }

    const track = await getTrackById(alias, userAccessToken, trackId)

    if (!track) {
      res.status(404).json({
        error: 'NotFound',
        message: 'Track not found',
        statusCode: 404,
      })
      return
    }

    const { expires, signature, expiresAt } = signStreamParams(
      alias,
      trackId,
      config.stream.expirySeconds
    )

    const base = `${req.protocol}://${req.get('host')}`
    const url = `${base}/api/audio/${alias}/${trackId}/stream?exp=${expires}&sig=${signature}`

    res.json({ url, expiresAt })
  } catch (error) {
    console.error('Error getting audio URL:', error)
    res.status(500).json({
      error: 'InternalServerError',
      message: 'Failed to get audio URL',
      statusCode: 500,
    })
  }
})

export default router
