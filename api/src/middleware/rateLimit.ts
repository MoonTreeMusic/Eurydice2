import { Request, Response, NextFunction } from 'express'

export interface RateLimitOptions {
  /** Length of the counting window in milliseconds. */
  windowMs: number
  /** Requests allowed per window, per key. */
  max: number
  /** Identifies the caller. Defaults to the client IP. */
  keyGenerator?: (req: Request) => string
  /** Response body message when the limit is exceeded. */
  message?: string
  /** Namespace so different limiters do not share counters. */
  name?: string
}

interface Bucket {
  count: number
  resetAt: number
}

const buckets = new Map<string, Bucket>()

/** Removes expired counters so the map cannot grow without bound. */
function sweep(now: number): void {
  if (buckets.size < 1000) return
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key)
  }
}

export function clientKey(req: Request): string {
  return req.ip || 'unknown'
}

/** Keys on the authenticated user when there is one, falling back to the IP. */
export function userKey(req: Request): string {
  return req.user?.alias || req.ip || 'unknown'
}

export function createRateLimiter(options: RateLimitOptions) {
  const {
    windowMs,
    max,
    keyGenerator = clientKey,
    message = 'Too many requests. Please try again later.',
    name = 'requests',
  } = options

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now()
    sweep(now)

    const key = `${name}:${keyGenerator(req)}`
    let bucket = buckets.get(key)

    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs }
      buckets.set(key, bucket)
    }

    bucket.count += 1

    res.setHeader('X-RateLimit-Limit', String(max))
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - bucket.count)))
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)))

    if (bucket.count > max) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))))
      res.status(429).json({
        error: 'TooManyRequests',
        message,
        statusCode: 429,
      })
      return
    }

    next()
  }
}

/** Test helper: clears all counters. */
export function resetRateLimits(): void {
  buckets.clear()
}
