import { describe, it, expect } from 'vitest'
import { sanitizeFilename } from './filenames.js'

describe('sanitizeFilename', () => {
  it('keeps an ordinary filename', () => {
    expect(sanitizeFilename('song.mp3')).toBe('song.mp3')
  })

  it('strips directory separators', () => {
    expect(sanitizeFilename('../../etc/passwd')).toBe('passwd')
    expect(sanitizeFilename('C:\\Windows\\System32\\evil.dll')).toBe('evil.dll')
    expect(sanitizeFilename('dir/sub/song.mp3')).toBe('song.mp3')
  })

  it('removes traversal segments that would escape the temp directory', () => {
    expect(sanitizeFilename('../../../evil.mp3')).not.toContain('/')
    expect(sanitizeFilename('..\\..\\evil.mp3')).not.toContain('\\')
  })

  it('removes control characters', () => {
    // eslint-disable-next-line no-control-regex
    expect(sanitizeFilename('song\u0000\u001b[31m.mp3')).not.toMatch(/[\x00-\x1f]/)
  })

  it('replaces characters that are invalid in filenames', () => {
    expect(sanitizeFilename('so<ng>:na"me?.mp3')).not.toMatch(/[<>:"|?*]/)
  })

  it('falls back when nothing usable remains', () => {
    expect(sanitizeFilename('')).toBe('track')
    expect(sanitizeFilename('///')).toBe('track')
  })

  it('caps the length of the name', () => {
    const long = `${'a'.repeat(500)}.mp3`
    expect(sanitizeFilename(long).length).toBeLessThanOrEqual(140)
    expect(sanitizeFilename(long).endsWith('.mp3')).toBe(true)
  })

  it('preserves the extension', () => {
    expect(sanitizeFilename('a.b.c.flac')).toBe('a.b.c.flac')
  })
})
