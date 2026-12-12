import { describe, it, expect } from 'vitest'
import { acceptableAudiences } from './auth.js'

// The API accepts tokens from both the v1.0 and v2.0 endpoints, and the two
// put different things in `aud`: the Application ID URI and the bare client
// id. Both have to be accepted or one of the two endpoints' tokens is
// rejected with "jwt audience invalid".
describe('acceptableAudiences', () => {
  it('accepts the Application ID URI and the bare client id', () => {
    const audience = 'api://890f0c0b-2ea3-42cd-9cca-4700a4b5f896'
    expect(acceptableAudiences(audience)).toEqual([
      'api://890f0c0b-2ea3-42cd-9cca-4700a4b5f896',
      '890f0c0b-2ea3-42cd-9cca-4700a4b5f896',
    ])
  })

  it('does not duplicate a bare client id', () => {
    expect(acceptableAudiences('890f0c0b-2ea3-42cd-9cca-4700a4b5f896')).toEqual([
      '890f0c0b-2ea3-42cd-9cca-4700a4b5f896',
    ])
  })

  it('leaves an unrecognised audience alone', () => {
    expect(acceptableAudiences('https://example.com/api')).toEqual(['https://example.com/api'])
  })
})
