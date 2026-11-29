import { Request } from 'express'
import { ipKeyGenerator } from 'express-rate-limit'

/**
 * Rate limit key for an authenticated request.
 *
 * Keying on the opaque alias rather than the IP means one user cannot exhaust
 * another user's allowance, and that a client behind a shared NAT is not
 * penalised for everyone else's traffic. The IP is the fallback for requests
 * that have not been authenticated yet.
 */
export function userKey(req: Request): string {
  return req.user?.alias || ipKeyGenerator(req.ip || '0.0.0.0')
}
