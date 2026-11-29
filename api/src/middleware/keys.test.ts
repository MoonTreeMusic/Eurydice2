import { describe, it, expect } from 'vitest'
import { userKey } from './keys.js'

describe('userKey', () => {
  it('keys on the authenticated alias when there is one', () => {
    const req = { user: { alias: 'abc123def456' }, ip: '10.0.0.1' } as never
    expect(userKey(req)).toBe('abc123def456')
  })

  it('falls back to the client IP when there is no user', () => {
    const req = { ip: '10.0.0.9' } as never
    const key = userKey(req)
    expect(key).toBeTruthy()
    expect(key).not.toContain('undefined')
  })

  it('gives different users different keys', () => {
    const a = { user: { alias: 'aaaaaaaaaaaa' }, ip: '10.0.0.1' } as never
    const b = { user: { alias: 'bbbbbbbbbbbb' }, ip: '10.0.0.1' } as never
    expect(userKey(a)).not.toBe(userKey(b))
  })
})
