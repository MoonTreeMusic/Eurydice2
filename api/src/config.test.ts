import { describe, it, expect } from 'vitest'
import { config, loadConfig, validateConfig } from './config/index.js'

describe('API Config', () => {
  it('should load config with required fields', () => {
    expect(config).toBeDefined()
    expect(config.port).toBeGreaterThan(0)
    expect(config.azure.storageAccountName).toBeDefined()
  })

  it('should have valid auth config', () => {
    expect(config.auth.tenantId).toBeDefined()
    expect(config.auth.clientId).toBeDefined()
    expect(config.auth.audience).toBeDefined()
    expect(config.auth.issuer).toBeDefined()
  })

  it('falls back to the local dev origins when CORS_ORIGINS is unset', () => {
    const original = process.env.CORS_ORIGINS
    delete process.env.CORS_ORIGINS

    try {
      const loaded = loadConfig()
      expect(loaded.cors.origins).toEqual(['http://localhost:5173', 'http://127.0.0.1:5173'])
    } finally {
      if (original === undefined) {
        delete process.env.CORS_ORIGINS
      } else {
        process.env.CORS_ORIGINS = original
      }
    }
  })

  it('parses CORS_ORIGINS as a comma separated list', () => {
    const original = process.env.CORS_ORIGINS
    process.env.CORS_ORIGINS = 'https://a.example, https://b.example ,'

    try {
      const loaded = loadConfig()
      expect(loaded.cors.origins).toEqual(['https://a.example', 'https://b.example'])
    } finally {
      if (original === undefined) {
        delete process.env.CORS_ORIGINS
      } else {
        process.env.CORS_ORIGINS = original
      }
    }
  })

  it('defaults the request body limit to the App Service cap', () => {
    const original = process.env.MAX_REQUEST_BODY_SIZE
    delete process.env.MAX_REQUEST_BODY_SIZE

    try {
      expect(loadConfig().maxRequestBodySize).toBe('32mb')
    } finally {
      if (original === undefined) {
        delete process.env.MAX_REQUEST_BODY_SIZE
      } else {
        process.env.MAX_REQUEST_BODY_SIZE = original
      }
    }
  })

  it('prefers AZURE_MI_CLIENT_ID for the managed identity', () => {
    const originalMi = process.env.AZURE_MI_CLIENT_ID
    const originalLegacy = process.env.AZURE_MANAGED_IDENTITY_CLIENT_ID

    process.env.AZURE_MI_CLIENT_ID = 'mi-client-id'
    delete process.env.AZURE_MANAGED_IDENTITY_CLIENT_ID

    try {
      expect(loadConfig().azure.managedIdentityClientId).toBe('mi-client-id')
    } finally {
      if (originalMi === undefined) {
        delete process.env.AZURE_MI_CLIENT_ID
      } else {
        process.env.AZURE_MI_CLIENT_ID = originalMi
      }
      if (originalLegacy === undefined) {
        delete process.env.AZURE_MANAGED_IDENTITY_CLIENT_ID
      } else {
        process.env.AZURE_MANAGED_IDENTITY_CLIENT_ID = originalLegacy
      }
    }
  })

  it('still accepts the legacy managed identity variable', () => {
    const originalMi = process.env.AZURE_MI_CLIENT_ID
    const originalLegacy = process.env.AZURE_MANAGED_IDENTITY_CLIENT_ID

    delete process.env.AZURE_MI_CLIENT_ID
    process.env.AZURE_MANAGED_IDENTITY_CLIENT_ID = 'legacy-mi-client-id'

    try {
      expect(loadConfig().azure.managedIdentityClientId).toBe('legacy-mi-client-id')
    } finally {
      if (originalMi === undefined) {
        delete process.env.AZURE_MI_CLIENT_ID
      } else {
        process.env.AZURE_MI_CLIENT_ID = originalMi
      }
      if (originalLegacy === undefined) {
        delete process.env.AZURE_MANAGED_IDENTITY_CLIENT_ID
      } else {
        process.env.AZURE_MANAGED_IDENTITY_CLIENT_ID = originalLegacy
      }
    }
  })

  describe('validateConfig', () => {
    const ORIGINAL = {
      pepper: process.env.AZURE_ALIAS_PEPPER,
      storageKey: process.env.AZURE_STORAGE_ACCOUNT_KEY,
      audience: process.env.AZURE_API_AUDIENCE,
      issuer: process.env.AZURE_API_ISSUER,
    }

    function restore() {
      const entries: [string, string | undefined][] = [
        ['AZURE_ALIAS_PEPPER', ORIGINAL.pepper],
        ['AZURE_STORAGE_ACCOUNT_KEY', ORIGINAL.storageKey],
        ['AZURE_API_AUDIENCE', ORIGINAL.audience],
        ['AZURE_API_ISSUER', ORIGINAL.issuer],
      ]
      for (const [key, value] of entries) {
        if (value === undefined) {
          delete process.env[key]
        } else {
          process.env[key] = value
        }
      }
    }

    it('flags a missing alias pepper', () => {
      delete process.env.AZURE_ALIAS_PEPPER
      try {
        expect(validateConfig(loadConfig()).join(' ')).toMatch(/AZURE_ALIAS_PEPPER is not configured/)
      } finally {
        restore()
      }
    })

    it('flags an unresolved Key Vault reference for the pepper', () => {
      process.env.AZURE_ALIAS_PEPPER =
        '@Microsoft.KeyVault(SecretUri=https://vault.vault.azure.net/secrets/EurydiceAliasPepper)'
      try {
        expect(validateConfig(loadConfig()).join(' ')).toMatch(/unresolved Key Vault reference/)
      } finally {
        restore()
      }
    })

    it('flags an unresolved Key Vault reference for the storage key', () => {
      process.env.AZURE_STORAGE_ACCOUNT_KEY =
        '@Microsoft.KeyVault(SecretUri=https://vault.vault.azure.net/secrets/EurydiceStorageAccountKey)'
      try {
        expect(validateConfig(loadConfig()).join(' ')).toMatch(/unresolved Key Vault reference/)
      } finally {
        restore()
      }
    })

    it('flags the issuer placeholder', () => {
      process.env.AZURE_API_ISSUER = 'https://login.microsoftonline.com/your_tenant/v2.0'
      try {
        expect(validateConfig(loadConfig()).join(' ')).toMatch(/your_tenant/)
      } finally {
        restore()
      }
    })
  })
})
