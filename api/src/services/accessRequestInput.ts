import { z } from 'zod'
import { config } from '../config/index.js'
import { normalizeAddress } from './accessRegistry.js'

const CONTROL_CHARACTERS = /[\p{Cc}]/gu

/**
 * Shape of an access-request submission.
 *
 * Control characters are stripped before validation rather than rejected, so a
 * pasted address with a stray newline is still usable, and so no control
 * character can reach a blob name or a log line.
 */
export const submitSchema = z.object({
  email: z
    .string()
    .transform((value) => value.replace(CONTROL_CHARACTERS, '').trim().toLowerCase())
    .pipe(z.string().email().max(254)),
  note: z
    .string()
    .transform((value) => value.replace(CONTROL_CHARACTERS, '').trim())
    .pipe(z.string().max(500))
    .optional(),
})

export type SubmitInput = z.infer<typeof submitSchema>

/**
 * Whether a request may be made for this address.
 *
 * An empty `ACCESS_REQUEST_ALLOWED_DOMAINS` means no restriction, which is the
 * default: the tenant is already closed, so this is an optional extra filter.
 */
export function domainAllowed(email: string): boolean {
  const allowed = config.account.requestAllowedDomains
  if (allowed.length === 0) return true

  const domain = email.split('@')[1] ?? ''
  return allowed.some((entry) => normalizeAddress(entry) === domain)
}
