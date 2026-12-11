import { describe, it, expect } from 'vitest'
import {
  parseKeyVaultReference,
  isKeyVaultReference,
  classifySecretFailure,
  describeSecretFailure,
  SecretResolutionError,
} from './secrets.js'

describe('parseKeyVaultReference', () => {
  it('parses a vault uri and secret name', () => {
    const reference = parseKeyVaultReference(
      '@Microsoft.KeyVault(SecretUri=https://eurydicekeyvaulttest.vault.azure.net/secrets/EurydiceAliasPepper)'
    )

    expect(reference).toEqual({
      vaultUri: 'https://eurydicekeyvaulttest.vault.azure.net',
      secretName: 'EurydiceAliasPepper',
    })
  })

  it('parses a reference that also names the managed identity', () => {
    const reference = parseKeyVaultReference(
      '@Microsoft.KeyVault(SecretUri=https://vault.vault.azure.net/secrets/TheSecret, ManagedIdentityId=076d8190-a236-491b-8558-af86bed21145)'
    )

    expect(reference?.secretName).toBe('TheSecret')
    expect(reference?.vaultUri).toBe('https://vault.vault.azure.net')
  })

  it('returns null for a plain value', () => {
    expect(parseKeyVaultReference('a-plain-secret-value')).toBeNull()
  })

  it('returns null for a malformed reference', () => {
    expect(parseKeyVaultReference('@Microsoft.KeyVault(SecretUri=nope)')).toBeNull()
  })
})

describe('isKeyVaultReference', () => {
  it('detects references', () => {
    expect(
      isKeyVaultReference('@Microsoft.KeyVault(SecretUri=https://v.vault.azure.net/secrets/S)')
    ).toBe(true)
  })

  it('does not treat plain values as references', () => {
    expect(isKeyVaultReference('plain')).toBe(false)
    expect(isKeyVaultReference(undefined)).toBe(false)
  })
})

describe('classifySecretFailure', () => {
  it('maps a forbidden response onto access denied', () => {
    expect(classifySecretFailure({ statusCode: 403 })).toBe('access denied')
    expect(classifySecretFailure({ code: 'Forbidden' })).toBe('access denied')
  })

  it('maps a missing secret onto secret not found', () => {
    expect(classifySecretFailure({ statusCode: 404 })).toBe('secret not found')
    expect(classifySecretFailure({ code: 'ResourceNotFound' })).toBe('secret not found')
  })

  it('falls back to unknown error', () => {
    expect(classifySecretFailure({ statusCode: 500 })).toBe('unknown error')
    expect(classifySecretFailure(undefined)).toBe('unknown error')
  })
})

describe('describeSecretFailure', () => {
  it('reports the reason of a resolution error', () => {
    expect(describeSecretFailure(new SecretResolutionError('secret not found'))).toBe(
      'secret not found'
    )
  })

  it('never reports anything carried by an unknown error', () => {
    // The SDK error embeds the secret reference. Nothing from it may reach a
    // log, so it is reported as an unknown error rather than inspected.
    const raw = new Error('Key Vault secret "EurydiceAliasPepper" has no value')

    expect(describeSecretFailure(raw)).toBe('unknown error')
    expect(describeSecretFailure({ code: 'Forbidden' })).toBe('unknown error')
    expect(describeSecretFailure(undefined)).toBe('unknown error')
  })
})
