import { createHmac } from 'crypto'
import { config } from '../config/index.js'

// Crockford base32 (lowercase, no i/l/o/u) keeps aliases short, sortable-ish,
// and safe for Azure container names without extra escaping.
const CROCKFORD = '0123456789abcdefghjkmnpqrstvwxyz'

export const ALIAS_LENGTH = 12

function base32Encode(buffer: Buffer): string {
  let bits = 0
  let value = 0
  let output = ''

  for (const byte of buffer) {
    value = (value << 8) | byte
    bits += 8

    while (bits >= 5) {
      output += CROCKFORD[(value >>> (bits - 5)) & 31]
      bits -= 5
    }

    value &= (1 << bits) - 1
  }

  if (bits > 0) {
    output += CROCKFORD[(value << (5 - bits)) & 31]
  }

  return output
}

/**
 * Maps an Entra object id to a stable, opaque per-user alias.
 *
 * The alias is what appears in container names, logs and API payloads; the raw
 * oid never leaves the API process. The pepper is deliberately independent of
 * the storage account key so that rotating the key cannot change aliases and
 * orphan every user's container.
 */
export function deriveUserAlias(oid: string, pepper: string = config.auth.aliasPepper): string {
  if (!oid) {
    throw new Error('Cannot derive a user alias without an object id')
  }

  if (!pepper) {
    throw new Error(
      'AZURE_ALIAS_PEPPER is not configured. Set it to the EurydiceAliasPepper Key Vault secret.'
    )
  }

  const digest = createHmac('sha256', pepper).update(oid, 'utf8').digest()
  return base32Encode(digest).slice(0, ALIAS_LENGTH)
}
