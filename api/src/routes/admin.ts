import { Request, Response, Router } from 'express'
import {
  approveRequest,
  isValidRequestId,
  listPendingRequests,
  rejectRequest,
} from '../services/accessRegistry.js'

const router = Router()

router.get('/access-requests', async (_req: Request, res: Response) => {
  try {
    const requests = await listPendingRequests()
    res.json({ requests })
  } catch (error) {
    console.error('Could not list access requests:', (error as Error).message)
    res.status(500).json({
      error: 'InternalServerError',
      message: 'Could not list access requests',
      statusCode: 500,
    })
  }
})

router.post('/access-requests/:id/approve', async (req: Request, res: Response) => {
  const id = String(req.params.id)
  if (!isValidRequestId(id)) {
    res.status(404).json({ error: 'NotFound', message: 'Not found', statusCode: 404 })
    return
  }

  try {
    const approval = await approveRequest(id, req.user!.email ?? '')
    if (!approval) {
      res.status(404).json({ error: 'NotFound', message: 'Not found', statusCode: 404 })
      return
    }

    // The invitation itself is a separate, manual step in the Entra admin
    // centre (DESIGN.md §14.9): this records the approval, it does not create
    // the account.
    res.json({ id, status: 'approved' })
  } catch (error) {
    console.error('Could not approve access request:', (error as Error).message)
    res.status(500).json({
      error: 'InternalServerError',
      message: 'Could not approve the access request',
      statusCode: 500,
    })
  }
})

router.post('/access-requests/:id/reject', async (req: Request, res: Response) => {
  const id = String(req.params.id)
  if (!isValidRequestId(id)) {
    res.status(404).json({ error: 'NotFound', message: 'Not found', statusCode: 404 })
    return
  }

  try {
    const rejected = await rejectRequest(id)
    if (!rejected) {
      res.status(404).json({ error: 'NotFound', message: 'Not found', statusCode: 404 })
      return
    }

    res.json({ id, status: 'rejected' })
  } catch (error) {
    console.error('Could not reject access request:', (error as Error).message)
    res.status(500).json({
      error: 'InternalServerError',
      message: 'Could not reject the access request',
      statusCode: 500,
    })
  }
})

export default router
