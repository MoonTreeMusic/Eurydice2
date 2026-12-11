import { describe, it, expect } from 'vitest'
import { resolveTokenAddress } from './auth.js'

// DESIGN.md §14.13 step 1: the gate and `/api/me` both key on the caller's
// address, and v2.0 tokens often carry neither `upn` nor `email`.
describe('resolveTokenAddress', () => {
  it('prefers preferred_username', () => {
    expect(
      resolveTokenAddress({
        preferred_username: 'user@example.com',
        email: 'other@example.com',
        upn: 'third@example.com',
      })
    ).toBe('user@example.com')
  })

  it('falls back to email when preferred_username is absent', () => {
    expect(resolveTokenAddress({ email: 'user@example.com', upn: 'third@example.com' })).toBe(
      'user@example.com'
    )
  })

  it('falls back to upn for a v1.0 token', () => {
    expect(resolveTokenAddress({ upn: 'user@example.com' })).toBe('user@example.com')
  })

  it('treats an empty string as absent rather than as the address', () => {
    expect(resolveTokenAddress({ preferred_username: '', email: 'user@example.com' })).toBe(
      'user@example.com'
    )
  })

  it('returns undefined when the token carries no address at all', () => {
    expect(resolveTokenAddress({})).toBeUndefined()
  })
})
