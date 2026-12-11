import { Request, Response, NextFunction } from 'express'
import { config } from '../config/index.js'
import { isApproved, normalizeAddress } from '../services/accessRegistry.js'

function inList(address: string, list: string[]): boolean {
  const normalized = normalizeAddress(address)
  return list.some((entry) => normalizeAddress(entry) === normalized)
}

function accountNotAllowed(res: Response): void {
  res.status(403).json({
    error: 'AccountNotAllowed',
    message: 'This account has not been approved for Eurydice yet.',
    statusCode: 403,
  })
}

/**
 * Application-level access gate (DESIGN.md §14.5).
 *
 * Applied after `authMiddleware` and before every route handler, so a caller
 * that is not approved never reaches a route and no storage container is ever
 * created for them. The gate only reads the shared access container.
 *
 * A request passes when the caller's address is in the static allowlist or has
 * an approval blob. When `ACCESS_REQUEST_ENABLED` is false the gate is not
 * applied at all, so a deployment that has not opted in keeps serving the users
 * it already has.
 */
export async function accessGate(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (!config.account.requestEnabled) {
    next()
    return
  }

  const address = req.user?.email
  if (!address) {
    // The token carried no usable address claim, so there is nothing to match
    // an approval against. Failing closed is the only safe answer.
    accountNotAllowed(res)
    return
  }

  if (inList(address, config.account.allowlist)) {
    next()
    return
  }

  try {
    if (await isApproved(address)) {
      next()
      return
    }
  } catch (error) {
    // The approval store is unreachable. Failing open would hand an unapproved
    // caller a library, so this fails closed instead.
    console.error('Access gate lookup failed:', (error as Error).message)
    res.status(500).json({
      error: 'InternalServerError',
      message: 'Could not verify account approval',
      statusCode: 500,
    })
    return
  }

  accountNotAllowed(res)
}

/**
 * Whether an address is listed in `ACCOUNT_ADMIN_EMAILS`.
 *
 * Also used by `/api/me` so the client can show admin affordances only to
 * administrators, rather than letting every user discover the routes exist.
 */
export function isAdminAddress(address: string | undefined): boolean {
  return !!address && inList(address, config.account.adminEmails)
}

/**
 * Restricts a route to the addresses in `ACCOUNT_ADMIN_EMAILS`.
 *
 * An admin authenticates exactly like any other user; there is no separate
 * admin credential and no separate admin token.
 */
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!isAdminAddress(req.user?.email)) {
    res.status(403).json({
      error: 'Forbidden',
      message: 'Administrator access is required',
      statusCode: 403,
    })
    return
  }

  next()
}
