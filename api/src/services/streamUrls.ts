import { createHmac, timingSafeEqual } from 'crypto'
import { config } from '../config/index.js'

/**
 * Signs and verifies the URLs the API uses to stream audio.
 *
 * The pepper that derives a user's alias also signs the URL. A signature is
 * therefore only ever valid for one alias and one track, so it cannot be
 * widened to another user's track by editing the URL.
 *
 * The URL carries its own authority rather than relying on an Authorization
 * header, which is what lets the browser hand it straight to an audio element.
 */
function signatureFor(alias: string, trackId: string, expires: number): string {
  return createHmac('sha256', config.auth.aliasPepper)
    .update(`${alias}\n${trackId}\n${expires}`)
    .digest('base64url')
}

export interface StreamParams {
  expires: number
  signature: string
  expiresAt: number
}

export function signStreamParams(
  alias: string,
  trackId: string,
  expiresInSeconds: number
): StreamParams {
  const expiresAt = Date.now() + expiresInSeconds * 1000
  const expires = Math.floor(expiresAt / 1000)

  return { expires, signature: signatureFor(alias, trackId, expires), expiresAt }
}

export function verifyStreamSignature(
  alias: string,
  trackId: string,
  expires: number,
  signature: string
): boolean {
  if (!Number.isFinite(expires)) return false
  if (expires * 1000 < Date.now()) return false

  const expected = Buffer.from(signatureFor(alias, trackId, expires))
  const provided = Buffer.from(signature)

  if (expected.length !== provided.length) return false
  return timingSafeEqual(expected, provided)
}
