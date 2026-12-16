import express, { Request, Response, Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { config } from '../config/index.js'
import { domainAllowed, submitSchema } from '../services/accessRequestInput.js'
import { requestAccess } from '../services/accountRequests.js'
import {
  getAccessRequest,
  isApproved,
  isValidRequestId,
} from '../services/accessRegistry.js'

const router = Router()

const tooManyRequests = (_req: Request, res: Response) => {
  res.status(429).json({
    error: 'TooManyRequests',
    message: 'Too many access requests. Please try again later.',
    statusCode: 429,
  })
}

// These limits are deliberately tighter than the global one: the endpoint is
// unauthenticated and writes to shared storage (DESIGN.md §14.7). They run
// before the body parser so a flood of large payloads is rejected unread.
const perHour = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: tooManyRequests,
})

const perDay = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: tooManyRequests,
})

/**
 * The limiters and the 4KB parser are mounted on the router rather than in
 * `index.ts` so they apply to this route only, and so they run before any body
 * is read. The kill switch is enforced per-handler below, where it hides the
 * endpoint entirely rather than reporting that it is switched off, so the
 * endpoint cannot be used to fingerprint a deployment.
 */
router.use(perHour, perDay, express.json({ limit: '4kb' }))

router.post('/', async (req: Request, res: Response) => {
  if (!config.account.requestEnabled) {
    res.status(404).json({ error: 'NotFound', message: 'Not found', statusCode: 404 })
    return
  }

  const parsed = submitSchema.safeParse(req.body ?? {})
  if (!parsed.success) {
    res.status(400).json({
      error: 'BadRequest',
      message: 'A valid email address is required',
      statusCode: 400,
    })
    return
  }

  const { email, note } = parsed.data

  if (!domainAllowed(email)) {
    res.status(400).json({
      error: 'BadRequest',
      message: 'That email domain cannot request access',
      statusCode: 400,
    })
    return
  }

  try {
    const redirectUrl = config.graph.inviteRedirectUrl || `${req.protocol}://${req.get('host')}/invited`
    const outcome = await requestAccess(email, note, redirectUrl)

    switch (outcome.kind) {
      case 'dailyLimit':
        res.status(429).json({
          error: 'DailyLimitReached',
          message: `The daily limit of ${outcome.limit} new accounts has been reached. Please try again tomorrow.`,
          statusCode: 429,
        })
        return

      case 'addressLimit':
        res.status(429).json({
          error: 'RequestAlreadyPending',
          message: 'A request for this address is already in progress.',
          statusCode: 429,
        })
        return

      case 'inviteFailed':
        res.status(502).json({
          error: 'InvitationFailed',
          message: `The invitation could not be sent: ${outcome.reason}`,
          statusCode: 502,
        })
        return

      case 'existing':
      case 'created':
        // The same shape is returned whether or not the address is already
        // approved or already a tenant member, so the endpoint cannot be used
        // to probe who has an account (DESIGN.md §14.7).
        res.status(201).json({ id: outcome.request.id, status: outcome.request.status })
        return
    }
  } catch (error) {
    console.error('Could not grant access:', (error as Error).message)
    res.status(500).json({
      error: 'InternalServerError',
      message: 'Could not grant access',
      statusCode: 500,
    })
  }
})

router.get('/:id', async (req: Request, res: Response) => {
  if (!config.account.requestEnabled) {
    res.status(404).json({ error: 'NotFound', message: 'Not found', statusCode: 404 })
    return
  }

  const id = String(req.params.id)
  if (!isValidRequestId(id)) {
    res.status(404).json({ error: 'NotFound', message: 'Not found', statusCode: 404 })
    return
  }

  try {
    const request = await getAccessRequest(id)
    if (!request) {
      res.status(404).json({ error: 'NotFound', message: 'Not found', statusCode: 404 })
      return
    }

    // An approval may land before the request blob is updated, and an address
    // can be approved through the allowlist path, so the store is the
    // authority on whether this person may sign in.
    let status = request.status
    if (status === 'pending' && (await isApproved(request.email))) {
      status = 'approved'
    }

    // Only the status is returned, never the address: possession of the
    // unguessable id is what authorises seeing it. A failure reason is
    // included, because it is the only thing that tells the person why their
    // invitation did not arrive.
    res.json({ id: request.id, status, error: request.error })
  } catch (error) {
    console.error('Could not read access request:', (error as Error).message)
    res.status(500).json({
      error: 'InternalServerError',
      message: 'Could not read the access request',
      statusCode: 500,
    })
  }
})

export default router
