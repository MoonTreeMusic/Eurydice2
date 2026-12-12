import { Request, Response, NextFunction } from 'express'
import jwt from 'jsonwebtoken'
import jwksClient from 'jwks-rsa'
import { config } from '../config/index.js'
import { deriveUserAlias } from '../services/identity.js'

interface AzureADTokenPayload {
  oid?: string
  sub?: string
  upn?: string
  email?: string
  preferred_username?: string
  name?: string
  appid?: string
  idtyp?: string
  azp?: string
}

/**
 * The identity attached to an authenticated request.
 *
 * Note the absence of `oid`/`sub`: the raw Entra object id never leaves the
 * API process. `alias` is the opaque, stable per-user handle used for storage
 * and returned to clients.
 */
interface RequestUser {
  alias: string
  name?: string
  email?: string
  accessToken: string
}

declare global {
  namespace Express {
    interface Request {
      user?: RequestUser
    }
  }
}

const client = jwksClient({
  jwksUri: `https://login.microsoftonline.com/${config.auth.tenantId}/discovery/v2.0/keys`,
  cache: true,
  cacheMaxAge: 86400000,
})

function getSigningKey(header: jwt.JwtHeader, callback: jwt.SigningKeyCallback): void {
  client.getSigningKey(header.kid, (err, key) => {
    if (err) {
      callback(err)
      return
    }
    const signingKey = key?.getPublicKey()
    callback(null, signingKey)
  })
}

function unauthorized(res: Response, message: string): void {
  res.status(401).json({
    error: 'Unauthorized',
    message,
    statusCode: 401,
  })
}

/**
 * The address a token identifies the user by.
 *
 * v2.0 tokens rarely carry `upn`, and often carry no `email` either, so
 * `preferred_username` is the reliable claim. The access gate (DESIGN.md §14.5)
 * and `/api/me` both key on this value, so a token that drops it would lock the
 * user out of their own library.
 */
export function resolveTokenAddress(
  payload: Pick<AzureADTokenPayload, 'preferred_username' | 'email' | 'upn'>
): string | undefined {
  return payload.preferred_username || payload.email || payload.upn
}

/**
 * The audience values a token may carry.
 *
 * A v1.0 token carries the resource's Application ID URI in `aud`
 * (`api://<client-id>`), while a v2.0 token carries the resource's client id
 * (the bare GUID). The API accepts tokens from both endpoints, so it has to
 * accept both forms of the audience. Both resolve to the same application, so
 * this does not widen what a token can reach.
 */
export function acceptableAudiences(
  audience: string = config.auth.audience
): [string, ...string[]] {
  const values: [string, ...string[]] = [audience]
  const clientId = audience.replace(/^api:\/\//, '')
  if (clientId && clientId !== audience) {
    values.push(clientId)
  }
  return values
}

export function authMiddleware(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    unauthorized(res, 'Missing or invalid authorization header')
    return
  }

  const token = authHeader.substring(7)

  const validIssuers: [string, ...string[]] = [
    config.auth.issuer,
    `https://sts.windows.net/${config.auth.tenantId}/`,
  ]

  jwt.verify(
    token,
    getSigningKey,
    {
      audience: acceptableAudiences(),
      issuer: validIssuers,
      algorithms: ['RS256'],
    },
    (err: Error | null, decoded: unknown) => {
      if (err) {
        console.error('JWT validation error:', err.message)
        unauthorized(res, 'Invalid or expired token')
        return
      }

      const payload = decoded as AzureADTokenPayload

      // App identities (device code / client credentials) are not users. They
      // would share a single storage namespace, so they are rejected outright.
      //
      // `appid` cannot be used to tell them apart: it names the client
      // application, and both v1.0 and v2.0 *user* tokens carry it. The
      // reliable discriminators are `idtyp === 'app'` on v2.0 and the absence
      // of a user object id — a v1.0 application token has `sub` (the app's
      // own object id) but no `oid`.
      if (payload.idtyp === 'app') {
        unauthorized(res, 'Application tokens are not accepted; sign in as a user')
        return
      }

      const oid = payload.oid
      if (!oid) {
        unauthorized(res, 'Token does not identify a user')
        return
      }

      try {
        req.user = {
          alias: deriveUserAlias(oid),
          name: payload.name,
          email: resolveTokenAddress(payload),
          accessToken: token,
        }
      } catch (aliasError) {
        console.error('Could not derive user alias:', (aliasError as Error).message)
        res.status(500).json({
          error: 'InternalServerError',
          message: 'Could not derive user identity',
          statusCode: 500,
        })
        return
      }

      next()
    }
  )
}
