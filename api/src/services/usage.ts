/**
 * How much a user may pull from their own blobs.
 *
 * Every stream is a transaction against the storage account, and the bytes
 * that come with it are the part that costs. A request limit alone does not
 * bound that: a caller can ask for the same track again and again, and each
 * time the account is charged for the whole file. So both are counted here —
 * how many times the blobs are asked for, and how many bytes are handed over.
 *
 * The counts are held in memory. They are a throttle, not a ledger: a restart
 * resets them, which costs an attacker a window rather than stopping them.
 */

export interface Usage {
  requests: number
  bytes: number
}

interface Entry {
  windowStartedAt: number
  usage: Usage
}

const entries = new Map<string, Entry>()

/**
 * What a user has done in the current window.
 *
 * The window is fixed rather than sliding, so the allowance is the same for
 * everyone and does not depend on when they happened to start.
 */
export function getUsage(key: string, windowMs: number, now = Date.now()): Usage {
  const entry = entries.get(key)

  if (!entry || now - entry.windowStartedAt >= windowMs) {
    return { requests: 0, bytes: 0 }
  }

  return entry.usage
}

/**
 * Records what a user has done, starting a new window if the old one is over.
 */
export function recordUsage(
  key: string,
  windowMs: number,
  added: { requests?: number; bytes?: number },
  now = Date.now()
): Usage {
  let entry = entries.get(key)

  if (!entry || now - entry.windowStartedAt >= windowMs) {
    entry = { windowStartedAt: now, usage: { requests: 0, bytes: 0 } }
    entries.set(key, entry)
  }

  entry.usage.requests += added.requests ?? 0
  entry.usage.bytes += added.bytes ?? 0

  return entry.usage
}

/**
 * Forgets the windows that have passed, so the map does not grow with every
 * alias that has ever streamed anything.
 */
export function pruneUsage(windowMs: number, now = Date.now()): void {
  for (const [key, entry] of entries) {
    if (now - entry.windowStartedAt >= windowMs) {
      entries.delete(key)
    }
  }
}
