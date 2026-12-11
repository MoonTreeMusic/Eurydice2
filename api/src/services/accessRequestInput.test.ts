import { describe, it, expect } from 'vitest'
import { config } from '../config/index.js'
import { domainAllowed, submitSchema } from './accessRequestInput.js'

describe('submitSchema', () => {
  it('accepts a plain address', () => {
    const parsed = submitSchema.safeParse({ email: 'user@example.com' })
    expect(parsed.success).toBe(true)
    expect(parsed.success && parsed.data.email).toBe('user@example.com')
  })

  it('normalises case and surrounding whitespace', () => {
    const parsed = submitSchema.safeParse({ email: '  User@Example.COM  ' })
    expect(parsed.success && parsed.data.email).toBe('user@example.com')
  })

  it('strips control characters before validating', () => {
    const parsed = submitSchema.safeParse({ email: 'user\n@example.com\r' })
    expect(parsed.success && parsed.data.email).toBe('user@example.com')
  })

  it('rejects an address that is not an address', () => {
    expect(submitSchema.safeParse({ email: 'not-an-address' }).success).toBe(false)
    expect(submitSchema.safeParse({}).success).toBe(false)
  })

  it('rejects an address beyond the RFC maximum length', () => {
    const local = 'a'.repeat(250)
    expect(submitSchema.safeParse({ email: `${local}@example.com` }).success).toBe(false)
  })

  it('accepts a note and strips control characters from it', () => {
    const parsed = submitSchema.safeParse({ email: 'user@example.com', note: 'hello\u0000world' })
    expect(parsed.success && parsed.data.note).toBe('helloworld')
  })

  it('rejects a note longer than 500 characters', () => {
    const parsed = submitSchema.safeParse({ email: 'user@example.com', note: 'a'.repeat(501) })
    expect(parsed.success).toBe(false)
  })
})

describe('domainAllowed', () => {
  it('allows everything when no domains are configured', () => {
    const original = config.account.requestAllowedDomains
    config.account.requestAllowedDomains = []
    try {
      expect(domainAllowed('user@anything.example')).toBe(true)
    } finally {
      config.account.requestAllowedDomains = original
    }
  })

  it('restricts to the configured domains, case-insensitively', () => {
    const original = config.account.requestAllowedDomains
    config.account.requestAllowedDomains = ['Example.com']
    try {
      expect(domainAllowed('user@example.com')).toBe(true)
      expect(domainAllowed('user@other.example')).toBe(false)
    } finally {
      config.account.requestAllowedDomains = original
    }
  })
})
