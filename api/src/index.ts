import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import morgan from 'morgan'
import { config, validateConfig } from './config/index.js'
import { authMiddleware } from './middleware/auth.js'
import { createRateLimiter, clientKey, userKey } from './middleware/rateLimit.js'
import libraryRoutes from './routes/library.js'
import playlistRoutes from './routes/playlists.js'
import audioRoutes from './routes/audio.js'

const app = express()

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

// Unauthenticated flood protection, keyed on the caller's IP. This runs before
// the body parser so a flood of large payloads is rejected without being read.
const ipLimiter = createRateLimiter({
  name: 'ip',
  windowMs: 5 * 60 * 1000,
  max: 600,
  keyGenerator: clientKey,
  message: 'Too many requests from this address. Please try again shortly.',
})
app.use(ipLimiter)

app.use(express.json({ limit: config.maxRequestBodySize }))

// Per-user limits, applied after authentication so they can key on the alias.
// The audio route mints a signed URL per track and the client asks for a whole
// queue at once, so it gets a much larger allowance than the read routes.
const libraryLimiter = createRateLimiter({
  name: 'user-library',
  windowMs: 60 * 1000,
  max: 300,
  keyGenerator: userKey,
  message: 'Too many library requests. Please slow down.',
})

const playlistLimiter = createRateLimiter({
  name: 'user-playlists',
  windowMs: 60 * 1000,
  max: 300,
  keyGenerator: userKey,
  message: 'Too many playlist requests. Please slow down.',
})

const audioLimiter = createRateLimiter({
  name: 'user-audio',
  windowMs: 60 * 1000,
  max: 6000,
  keyGenerator: userKey,
  message: 'Too many playback URL requests. Please slow down.',
})

// Scanning uploads files and runs ffprobe on the server, so it gets a tight
// budget of its own (applied to the scan route only).

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', env: config.env })
})

// Identity of the signed-in user. Deliberately exposes the opaque alias and
// never the Entra object id.
app.get('/api/me', authMiddleware, (req, res) => {
  res.json({
    alias: req.user!.alias,
    name: req.user!.name ?? null,
    email: req.user!.email ?? null,
  })
})

app.use('/api/library', authMiddleware, libraryLimiter, libraryRoutes)
app.use('/api/playlists', authMiddleware, playlistLimiter, playlistRoutes)
app.use('/api/audio', authMiddleware, audioLimiter, audioRoutes)

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled error:', err)
  res.status(500).json({
    error: 'InternalServerError',
    message: 'An unexpected error occurred',
    statusCode: 500,
  })
})

app.listen(config.port, () => {
  console.log(`Eurydice API running on port ${config.port} (${config.env})`)
})

export default app
