import { describe, it, expect } from 'vitest'
import { getUsage, recordUsage, pruneUsage } from './usage.js'

const HOUR = 60 * 60 * 1000

// The counts are held in the module, so each test uses its own alias.
describe('usage', () => {
  it('starts at nothing', () => {
    expect(getUsage('fresh', HOUR)).toEqual({ requests: 0, bytes: 0 })
  })

  it('counts the requests and the bytes', () => {
    recordUsage('counted', HOUR, { requests: 1, bytes: 500 })
    recordUsage('counted', HOUR, { requests: 1, bytes: 250 })

    expect(getUsage('counted', HOUR)).toEqual({ requests: 2, bytes: 750 })
  })

  it('keeps one alias apart from another', () => {
    recordUsage('one', HOUR, { requests: 1, bytes: 100 })
    recordUsage('two', HOUR, { requests: 1, bytes: 200 })

    expect(getUsage('one', HOUR).bytes).toBe(100)
    expect(getUsage('two', HOUR).bytes).toBe(200)
  })

  it('starts a new window when the old one has passed', () => {
    const now = 1_000_000
    recordUsage('windowed', HOUR, { requests: 5, bytes: 500 }, now)

    expect(getUsage('windowed', HOUR, now + HOUR - 1).requests).toBe(5)
    expect(getUsage('windowed', HOUR, now + HOUR)).toEqual({ requests: 0, bytes: 0 })
  })

  it('counts the new window from the first request in it', () => {
    const now = 2_000_000
    recordUsage('started', HOUR, { requests: 1, bytes: 10 }, now)

    // The window starts when the first request arrives, not on the hour.
    expect(getUsage('started', HOUR, now + HOUR - 1).requests).toBe(1)
    expect(getUsage('started', HOUR, now + HOUR).requests).toBe(0)
  })

  it('forgets the windows that have passed', () => {
    const now = 3_000_000
    recordUsage('pruned', HOUR, { requests: 1, bytes: 10 }, now)

    pruneUsage(HOUR, now)
    expect(getUsage('pruned', HOUR, now).requests).toBe(1)

    pruneUsage(HOUR, now + HOUR)
    expect(getUsage('pruned', HOUR, now + HOUR).requests).toBe(0)
  })
})
