import 'dotenv/config'
import express, { Request, Response } from 'express'
import cors from 'cors'
import helmet from 'helmet'
import morgan from 'morgan'
import { config, validateConfig } from './config/index.js'
import { authMiddleware } from './middleware/auth.js'
import { accessGate, isAdminAddress, requireAdmin } from './middleware/access.js'
import { userKey } from './middleware/keys.js'
import { hydrateSecrets, describeSecretFailure } from './services/secrets.js'
import { ensureAccount } from './services/blobStorage.js'
import { rateLimit } from 'express-rate-limit'
import libraryRoutes from './routes/library.js'
import playlistRoutes from './routes/playlists.js'
import audioRoutes from './routes/audio.js'
import audioStreamRoutes from './routes/audioStream.js'
import accessRequestRoutes from './routes/accessRequests.js'
import adminRoutes from './routes/admin.js'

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

// Mounted ahead of the global limiter and the global body parser so the route
// keeps its own tighter limits and its own 4KB body cap (DESIGN.md §14.7).
app.use('/api/access-requests', accessRequestRoutes)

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

/**
 * Where a B2B invitation lands after it is redeemed.
 *
 * The app is a desktop application, so there is no web page to return to. This
 * says what happened and what to do next.
 */
app.get('/invited', (_req, res) => {
  res.type('html').send(
    `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><title>Eurydice</title></head>
  <body style="font-family:system-ui,sans-serif;max-width:34rem;margin:4rem auto;padding:0 1rem;line-height:1.6">
    <h1 style="font-size:1.4rem">Your Eurydice account is ready</h1>
    <p>You have been added to the Eurydice directory. Open the Eurydice app and sign in with the same address you were invited on.</p>
    <p>If you have not seen the invitation email, look in your spam folder.</p>
  </body>
</html>`
  )
})

// Identity of the signed-in user. Deliberately exposes the opaque alias and
// never the Entra object id.
app.get(
  '/api/me',
  authMiddleware,
  accessGate,
  rateLimit({
    windowMs: 60 * 1000,
    limit: 300,
    keyGenerator: userKey,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: tooManyRequests,
  }),
  async (req, res) => {
    const alias = req.user!.alias
    try {
      const { created } = await ensureAccount(alias, req.user!.accessToken)
      res.json({
        alias,
        name: req.user!.name ?? null,
        email: req.user!.email ?? null,
        // False only on the request that provisioned the account, which drives
        // the first-scan welcome state (DESIGN.md §14.8).
        provisioned: !created,
        isAdmin: isAdminAddress(req.user!.email),
        // What the client may upload. Knowing these up front means a file that
        // is too large or of an unsupported type is never sent at all.
        maxUploadBytes: config.upload.maxBytes,
        allowedExtensions: Object.keys(config.upload.mimeTypes),
      })
    } catch (error) {
      console.error('Could not provision account:', (error as Error).message)
      res.status(500).json({
        error: 'InternalServerError',
        message: 'Could not provision the account',
        statusCode: 500,
      })
    }
  }
)

// Per-user limits, applied after authentication so they can key on the alias.
// The audio route mints a signed URL per track and the client asks for a whole
// queue at once, so it gets a much larger allowance than the read routes.
app.use(
  '/api/library',
  authMiddleware,
  accessGate,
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
  accessGate,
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
// The stream route carries its own authority in the URL, so it is mounted
// before the authenticated one: it goes through neither the access gate nor
// the token check, because the signature is what authorises it.
app.use('/api/audio', audioStreamRoutes)

app.use(
  '/api/audio',
  authMiddleware,
  accessGate,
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

// Admin routes deliberately sit *outside* the access gate: an administrator who
// is not yet approved themselves must still be able to approve the first
// request, otherwise the system can never be bootstrapped.
app.use('/api/admin', authMiddleware, requireAdmin, adminRoutes)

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

  console.log('[Config] Account model:', {
    accessRequests: config.account.requestEnabled ? 'enabled' : 'disabled (access gate off)',
    admins: config.account.adminEmails.length,
    allowlisted: config.account.allowlist.length,
  })

  app.listen(config.port, () => {
    console.log(`Eurydice API running on port ${config.port} (${config.env})`)
  })
}

void start()

export default app
