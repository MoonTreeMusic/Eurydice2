import { describe, it, expect } from 'vitest'
import { deriveUserAlias, ALIAS_LENGTH } from './identity.js'
import { getContainerName } from './blobStorage.js'

const PEPPER = 'test-pepper-value'

describe('deriveUserAlias', () => {
  it('is deterministic for the same object id and pepper', () => {
    const oid = '11111111-1111-4111-8111-111111111111'
    expect(deriveUserAlias(oid, PEPPER)).toBe(deriveUserAlias(oid, PEPPER))
  })

  it('produces different aliases for different users', () => {
    expect(deriveUserAlias('user-a', PEPPER)).not.toBe(deriveUserAlias('user-b', PEPPER))
  })

  it('produces a different alias when the pepper changes', () => {
    // The pepper is deliberately independent of the storage account key so that
    // rotating that key cannot orphan a user's container.
    expect(deriveUserAlias('user-a', PEPPER)).not.toBe(deriveUserAlias('user-a', 'other-pepper'))
  })

  it('is a lowercase base32 string of the expected length', () => {
    const alias = deriveUserAlias('user-a', PEPPER)
    expect(alias).toHaveLength(ALIAS_LENGTH)
    expect(alias).toMatch(/^[0-9a-hjkmnp-tv-z]+$/)
  })

  it('never returns the raw object id', () => {
    const oid = '11111111-1111-4111-8111-111111111111'
    expect(deriveUserAlias(oid, PEPPER)).not.toContain(oid)
    expect(deriveUserAlias(oid, PEPPER)).not.toContain(oid.slice(0, 8))
  })

  it('throws when no pepper is configured', () => {
    expect(() => deriveUserAlias('user-a', '')).toThrow(/AZURE_ALIAS_PEPPER/)
  })

  it('throws when no object id is given', () => {
    expect(() => deriveUserAlias('', PEPPER)).toThrow(/object id/)
  })
})

describe('getContainerName', () => {
  it('namespaces a user by alias', () => {
    expect(getContainerName(deriveUserAlias('user-a', PEPPER))).toMatch(/^user-[0-9a-z]{12}$/)
  })

  it('does not contain the raw object id', () => {
    const oid = '11111111-1111-4111-8111-111111111111'
    const container = getContainerName(deriveUserAlias(oid, PEPPER))
    expect(container).not.toContain(oid)
    expect(container).not.toContain(oid.slice(0, 8))
  })
})
