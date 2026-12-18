import { describe, it, expect } from 'vitest'
import * as core from './index.js'

// The entry point is what the clients import by name. A re-export of
// something that is not exported is a load-time error in the browser and
// nothing else, so it is checked here rather than found on a screen.
const EXPORTS = [
  'ApiError',
  'EurydiceApiClient',
  'apiClient',
  'apiScopeFor',
  'formatDuration',
  'trackMatchesQuery',
]

describe('the package entry point', () => {
  it('exports everything the clients import', () => {
    for (const name of EXPORTS) {
      expect(core[name], name).toBeDefined()
    }
  })
})
