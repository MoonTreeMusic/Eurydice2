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
  graph: {
    inviteRedirectUrl?: string
  }
  limits: {
    maxNewAccountsPerDay: number
    maxOpenRequestsPerAddress: number
    /**
     * How many times a user may pull from their own blobs in an hour.
     *
     * The stream link is signed rather than authenticated, so the route
     * cannot count on the signed-in user: it counts on the alias the
     * signature covers.
     */
    streamRequestsPerHourPerUser: number
    /**
     * How many bytes a user may pull from their own blobs in an hour.
     *
     * The transactions are cheap; the bytes that come with them are what
     * costs. A request limit on its own does not bound that, because the same
     * track can be asked for again and again.
     */
    streamBytesPerHourPerUser: number
    /**
     * How many bytes may be pulled from the blobs in an hour by one address.
     *
     * This is the bound on what the storage account can be billed for from
     * one place. A person behind a shared address is part of it, so it is
     * several times the per-user allowance.
     */
    streamBytesPerHourPerAddress: number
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
  upload: {
    maxBytes: number
    mimeTypes: Record<string, string>
  }
  storage: {
    /**
     * How much one user's library may hold, in bytes. Zero means no limit.
     *
     * The storage is not paid for yet, so this is a limit rather than a
     * plan: it exists so that a public build of the app cannot be used to
     * fill the storage account. When the storage is something people pay
     * for, this becomes the allowance that comes with what they have paid
     * for, and the account carries the plan it is on.
     */
    quotaBytesPerUser: number
  }
  stream: {
    expirySeconds: number
  }
  ffprobe: {
    path: string
  }
}

const DEFAULT_CORS_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173']

/**
 * The audio formats the app accepts, and the content type each is stored as.
 *
 * The client filters its file picker with the same list and the server checks
 * it again: the client is not trusted to have done so. The content type comes
 * from the extension rather than from the client, because the body is sent as
 * raw bytes and carries no type of its own.
 */
const UPLOAD_MIME_TYPES: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.opus': 'audio/opus',
  '.wma': 'audio/x-ms-wma',
  '.webm': 'audio/webm',
}

/**
 * Parses a size such as `30mb` into bytes.
 *
 * The request body limit is configured as a string because that is what the
 * body parser takes, but the client needs the number to check a file against
 * before sending it.
 */
function parseSize(value: string): number {
  const match = /^(\d+(?:\.\d+)?)\s*(b|kb|mb|gb)?$/i.exec(value.trim())
  if (!match) return 0

  const units: Record<string, number> = {
    b: 1,
    kb: 1024,
    mb: 1024 * 1024,
    gb: 1024 * 1024 * 1024,
  }
  const unit = (match[2] || 'b').toLowerCase()

  return Math.floor(parseFloat(match[1]) * (units[unit] ?? 1))
}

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
    graph: {
      inviteRedirectUrl: process.env.INVITE_REDIRECT_URL,
    },
    limits: {
      maxNewAccountsPerDay: parseInt(process.env.MAX_NEW_ACCOUNTS_PER_DAY || '50', 10),
      maxOpenRequestsPerAddress: parseInt(process.env.MAX_OPEN_REQUESTS_PER_ADDRESS || '1', 10),
      streamRequestsPerHourPerUser: parseInt(
        process.env.STREAM_REQUESTS_PER_HOUR_PER_USER || '600',
        10
      ),
      streamBytesPerHourPerUser: parseSize(
        process.env.STREAM_BYTES_PER_HOUR_PER_USER || '1gb'
      ),
      streamBytesPerHourPerAddress: parseSize(
        process.env.STREAM_BYTES_PER_HOUR_PER_ADDRESS || '4gb'
      ),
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
    upload: {
      maxBytes: parseSize(process.env.MAX_REQUEST_BODY_SIZE || '30mb'),
      mimeTypes: UPLOAD_MIME_TYPES,
    },
    storage: {
      quotaBytesPerUser: parseSize(process.env.MAX_USER_STORAGE_BYTES || '1gb'),
    },
    stream: {
      expirySeconds: parseInt(process.env.STREAM_URL_EXPIRY_SECONDS || '3600', 10),
    },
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