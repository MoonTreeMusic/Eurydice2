import { describe, it, expect } from 'vitest'
import { styles } from './styles.js'
import { colors } from './tokens.js'

describe('the styles', () => {
  it('has no rule with a missing value', () => {
    // A typo in a style name is a silent hole: the rule is simply not
    // applied, and nothing complains.
    for (const [name, style] of Object.entries(styles)) {
      for (const [property, value] of Object.entries(style)) {
        expect(value, `${name}.${property}`).not.toBeUndefined()
      }
    }
  })

  it('paints with the tokens rather than with colours of its own', () => {
    const tokenValues = new Set(Object.values(colors))

    for (const [name, style] of Object.entries(styles)) {
      for (const [property, value] of Object.entries(style)) {
        if (!property.toLowerCase().includes('color')) continue
        if (typeof value !== 'string') continue
        if (!value.startsWith('#')) continue
        expect(tokenValues.has(value), `${name}.${property}`).toBe(true)
      }
    }
  })
})
