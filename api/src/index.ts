import 'dotenv/config'
import express, { Request, Response } from 'express'
import cors from 'cors'
import helmet from 'helmet'
import morgan from 'morgan'
import { config, validateConfig } from './config/index.js'
import { authMiddleware } from './middleware/auth.js'
import { userKey } from './middleware/keys.js'
import { hydrateSecrets, describeSecretFailure } from './services/secrets.js'
import { rateLimit } from 'express-rate-limit'
import libraryRoutes from './routes/library.js'
import playlistRoutes from './routes/playlists.js'
import audioRoutes from './routes/audio.js'

const app = express()

app.use(helmet())
app.use(
  cors({
    origin: config.cors.origins,
    credentials: true,
  })
)
app.use(morgan('combined'))

// Behind App Service the client IP arrives in a forwarded header.
app.set('trust proxy', 1)

const tooManyRequests = (_req: Request, res: Response) => {
  res.status(429).json({
    error: 'TooManyRequests',
    message: 'Too many requests. Please try again later.',
    statusCode: 429,
  })
}

// Unauthenticated flood protection, keyed on the caller's IP. This runs before
// the body parser so a flood of large payloads is rejected without being read.
app.use(
  rateLimit({
    windowMs: 5 * 60 * 1000,
    limit: 600,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: tooManyRequests,
  })
)

app.use(express.json({ limit: config.maxRequestBodySize }))

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', env: config.env })
})

// Identity of the signed-in user. Deliberately exposes the opaque alias and
// never the Entra object id.
app.get(
  '/api/me',
  authMiddleware,
  rateLimit({
    windowMs: 60 * 1000,
    limit: 300,
    keyGenerator: userKey,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: tooManyRequests,
  }),
  (req, res) => {
    res.json({
      alias: req.user!.alias,
      name: req.user!.name ?? null,
      email: req.user!.email ?? null,
    })
  }
)

// Per-user limits, applied after authentication so they can key on the alias.
// The audio route mints a signed URL per track and the client asks for a whole
// queue at once, so it gets a much larger allowance than the read routes.
app.use(
  '/api/library',
  authMiddleware,
  rateLimit({
    windowMs: 60 * 1000,
    limit: 300,
    keyGenerator: userKey,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: tooManyRequests,
  }),
  libraryRoutes
)
app.use(
  '/api/playlists',
  authMiddleware,
  rateLimit({
    windowMs: 60 * 1000,
    limit: 300,
    keyGenerator: userKey,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: tooManyRequests,
  }),
  playlistRoutes
)
app.use(
  '/api/audio',
  authMiddleware,
  rateLimit({
    windowMs: 60 * 1000,
    limit: 6000,
    keyGenerator: userKey,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: tooManyRequests,
  }),
  audioRoutes
)

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled error:', err)
  res.status(500).json({
    error: 'InternalServerError',
    message: 'An unexpected error occurred',
    statusCode: 500,
  })
})

async function start(): Promise<void> {
  // Key Vault references in the app settings are resolved here rather than by
  // App Service, which passes them through unchanged on this app.
  try {
    await hydrateSecrets()
  } catch (error) {
    // Only a fixed literal is logged. The SDK error embeds the secret
    // reference, which comes from the environment, so neither it nor any
    // property read from it may be written to the logs (js/clear-text-logging).
    console.error(
      '[Config] Could not resolve secrets from Key Vault:',
      describeSecretFailure(error)
    )
    process.exit(1)
  }

  const configProblems = validateConfig()
  if (configProblems.length > 0) {
    console.error('[Config] Invalid configuration:')
    for (const problem of configProblems) {
      console.error(`  - ${problem}`)
    }
    process.exit(1)
  }

  console.log('[Config] Azure auth config:', {
    tenantId: config.auth.tenantId ? '(set)' : '(MISSING)',
    clientId: config.auth.clientId ? '(set)' : '(MISSING)',
    audience: config.auth.audience,
    issuer: config.auth.issuer,
    aliasPepper: config.auth.aliasPepper ? '(set)' : '(MISSING)',
    managedIdentity: config.azure.managedIdentityClientId ? '(set)' : '(none)',
    storageAccountKey: config.azure.storageAccountKey ? '(set)' : '(none)',
  })

  app.listen(config.port, () => {
    console.log(`Eurydice API running on port ${config.port} (${config.env})`)
  })
}

void start()

export default app
