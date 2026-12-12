export interface Config {
  env: 'local' | 'staging' | 'production'
  port: number
  azure: {
    storageAccountName: string
    storageAccountKey?: string
    blobServiceUrl: string
    managedIdentityClientId?: string
  }
  auth: {
    tenantId: string
    clientId: string
    audience: string
    issuer: string
    clientSecret?: string
    aliasPepper: string
  }
  cors: {
    origins: string[]
  }
  account: {
    adminEmails: string[]
    allowlist: string[]
    requestAllowedDomains: string[]
    requestEnabled: boolean
  }
  maxRequestBodySize: string
  ffprobe: {
    path: string
  }
}

const DEFAULT_CORS_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173']

function parseList(value: string | undefined): string[] {
  if (!value) return []
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
}

function parseOrigins(value: string | undefined): string[] {
  return parseList(value)
}

export function loadConfig(): Config {
  const env = (process.env.NODE_ENV || 'local') as 'local' | 'staging' | 'production'
  const corsOrigins = parseOrigins(process.env.CORS_ORIGINS)

  const config: Config = {
    env,
    port: parseInt(process.env.PORT || '3000', 10),
    azure: {
      storageAccountName: process.env.AZURE_STORAGE_ACCOUNT_NAME || '',
      storageAccountKey: process.env.AZURE_STORAGE_ACCOUNT_KEY,
      blobServiceUrl: process.env.AZURE_BLOB_SERVICE_URL || 'https://blob.core.windows.net',
      managedIdentityClientId:
        process.env.AZURE_MI_CLIENT_ID || process.env.AZURE_MANAGED_IDENTITY_CLIENT_ID,
    },
    auth: {
      tenantId: process.env.AZURE_TENANT_ID || '',
      clientId: process.env.AZURE_CLIENT_ID || '',
      audience: process.env.AZURE_API_AUDIENCE || '',
      issuer: process.env.AZURE_API_ISSUER || '',
      clientSecret: process.env.AZURE_CLIENT_SECRET,
      aliasPepper: process.env.AZURE_ALIAS_PEPPER || '',
    },
    cors: {
      origins: corsOrigins.length > 0 ? corsOrigins : DEFAULT_CORS_ORIGINS,
    },
    account: {
      adminEmails: parseList(process.env.ACCOUNT_ADMIN_EMAILS),
      allowlist: parseList(process.env.ACCOUNT_ALLOWLIST),
      requestAllowedDomains: parseList(process.env.ACCESS_REQUEST_ALLOWED_DOMAINS),
      // Opt-in. While this is false the access gate is not applied at all, so
      // an unconfigured deployment keeps serving the users it already has
      // rather than locking everyone out of their own library.
      requestEnabled: process.env.ACCESS_REQUEST_ENABLED === 'true',
    },
    maxRequestBodySize: process.env.MAX_REQUEST_BODY_SIZE || '30mb',
    ffprobe: {
      path: process.env.FFPROBE_PATH || 'ffprobe',
    },
  }

  return config
}

export const config = loadConfig()

const KV_REFERENCE_PREFIX = '@Microsoft.KeyVault'

/**
 * Fails fast on configuration that would silently break isolation.
 *
 * An unresolved Key Vault reference is passed through to the app as the
 * literal reference text. If that ever became the alias pepper, every user
 * would derive the same alias and share one storage container.
 */
export function validateConfig(cfg: Config = config): string[] {
  const problems: string[] = []

  const pepper = cfg.auth.aliasPepper
  if (!pepper) {
    problems.push('AZURE_ALIAS_PEPPER is not configured')
  } else if (pepper.startsWith(KV_REFERENCE_PREFIX)) {
    problems.push(
      'AZURE_ALIAS_PEPPER is an unresolved Key Vault reference. ' +
        'The App Service identity needs "Key Vault Secrets User" on the vault.'
    )
  }

  const storageKey = cfg.azure.storageAccountKey
  if (storageKey && storageKey.startsWith(KV_REFERENCE_PREFIX)) {
    problems.push(
      'AZURE_STORAGE_ACCOUNT_KEY is an unresolved Key Vault reference. ' +
        'The App Service identity needs "Key Vault Secrets User" on the vault.'
    )
  }

  if (!cfg.auth.audience) {
    problems.push('AZURE_API_AUDIENCE is not configured')
  }

  if (cfg.auth.issuer && cfg.auth.issuer.includes('your_tenant')) {
    problems.push('AZURE_API_ISSUER still contains the "your_tenant" placeholder')
  }

  if (cfg.account.requestEnabled && cfg.account.adminEmails.length === 0) {
    problems.push(
      'ACCESS_REQUEST_ENABLED is true but ACCOUNT_ADMIN_EMAILS is empty, so no access ' +
        'request could ever be approved'
    )
  }

  return problems
}