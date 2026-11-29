import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import morgan from 'morgan'
import { config, validateConfig } from './config/index.js'
import { authMiddleware } from './middleware/auth.js'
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
app.use(express.json({ limit: config.maxRequestBodySize }))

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

app.use('/api/library', authMiddleware, libraryRoutes)
app.use('/api/playlists', authMiddleware, playlistRoutes)
app.use('/api/audio', authMiddleware, audioRoutes)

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
