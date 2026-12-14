import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.hoisted(() => {
  process.env.AZURE_ALIAS_PEPPER = 'test-pepper-value'
})

import { signStreamParams, verifyStreamSignature } from './streamUrls.js'

const ALIAS = 'kfhcgskz41vv'
const TRACK_ID = 't_01ARZ3NDEKTSV4RRFFQ69G5FAV'

describe('stream url signatures', () => {
  beforeEach(() => {
    vi.useRealTimers()
  })

  it('accepts a signature it produced', () => {
    const { expires, signature } = signStreamParams(ALIAS, TRACK_ID, 3600)
    expect(verifyStreamSignature(ALIAS, TRACK_ID, expires, signature)).toBe(true)
  })

  it('rejects a signature made for another track', () => {
    const { expires, signature } = signStreamParams(ALIAS, TRACK_ID, 3600)
    expect(verifyStreamSignature(ALIAS, 't_01ARZ3NDEKTSV4RRFFQ69G5FAB', expires, signature)).toBe(
      false
    )
  })

  it('rejects a signature made for another alias', () => {
    const { expires, signature } = signStreamParams(ALIAS, TRACK_ID, 3600)
    expect(verifyStreamSignature('fmmwdncezhak', TRACK_ID, expires, signature)).toBe(false)
  })

  it('rejects a signature whose expiry was extended', () => {
    const { expires, signature } = signStreamParams(ALIAS, TRACK_ID, 3600)
    expect(verifyStreamSignature(ALIAS, TRACK_ID, expires + 86400, signature)).toBe(false)
  })

  it('rejects an expired signature', () => {
    const { expires, signature } = signStreamParams(ALIAS, TRACK_ID, 3600)
    vi.useFakeTimers()
    vi.setSystemTime(new Date((expires + 10) * 1000))
    expect(verifyStreamSignature(ALIAS, TRACK_ID, expires, signature)).toBe(false)
  })

  it('rejects a signature of the wrong length without throwing', () => {
    const { expires } = signStreamParams(ALIAS, TRACK_ID, 3600)
    expect(verifyStreamSignature(ALIAS, TRACK_ID, expires, 'short')).toBe(false)
    expect(verifyStreamSignature(ALIAS, TRACK_ID, expires, '')).toBe(false)
  })

  it('rejects a signature that is not a number at all', () => {
    expect(verifyStreamSignature(ALIAS, TRACK_ID, Number.NaN, 'anything')).toBe(false)
  })
})
