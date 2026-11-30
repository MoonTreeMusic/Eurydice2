import { describe, it, expect } from 'vitest'
import { parseKeyVaultReference, isKeyVaultReference } from './secrets.js'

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
