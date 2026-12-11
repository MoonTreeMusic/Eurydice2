# Eurydice Architecture Design Doc

*Last updated 2026-11-28. Supersedes `DesignDoc.md` (deleted — it was a near-duplicate of this file with un-fenced diagrams that rendered as broken ASCII art).*

## 1. Status

Desktop music player with a cloud backend. Electron + React on the desktop, Expo + React Native on mobile, one Express API on Azure App Service, per-user Azure Blob Storage.

Auth is user-facing (Entra ID sign-in) but **the implementation does not yet do that** — see §2.2. The immediate goal is to make user auth real, then port to mobile.

## 2. As-built today

### 2.1 API — `api/`

Express + TypeScript, `api/src/`. 15 routes: 14 under `/api/*` (all JWT-protected via `middleware/auth.ts`) plus a public `GET /health`.

| Path | Handler |
|---|---|
| `/api/library/tracks` | GET, POST `scan`, DELETE `tracks/:id` |
| `/api/library/settings/:key` | GET, PUT |
| `/api/playlists` | GET, POST, GET/PUT/DELETE `playlists/:id`, POST/DELETE/PUT `playlists/:id/tracks` |
| `/api/audio/:trackId/url` | GET → `{ url, expiresAt }` |

- **Auth** — `middleware/auth.ts` validates RS256 JWTs via JWKS, accepts v2.0 and v1.0 issuers, derives identity from `oid`.
- **Storage** — `services/blobStorage.ts`: one container per user, named `user-{oid}`; `library.json` + `tracks/{id}_{filename}` blobs.
- **Credentials** — priority: storage account key → managed identity (only when `NODE_ENV=production`) → OBO → throw.
- **Metadata** — `services/library.ts`; `library.json` holds `{ tracks, playlists, settings, nextId, nextPlaylistId }`, read-modify-written with **no ETag**.
- **ffprobe** — `services/ffprobe.ts`, server-side, at upload time only.
- **Config** — one flat `config/index.ts`. There is **no** `default.ts`/`staging.ts`/`production.ts` split.

### 2.2 Known deviations from intended behaviour

| # | Issue | Location |
|---|---|---|
| 1 | Local dev uses **device-code app auth**, not user auth. The client prefers it whenever `AZURE_CLIENT_ID`/`AZURE_TENANT_ID` are set (they are) → the API receives an *app* token and maps `oid = appid`, so every "user" shares one container | `src/renderer/api/client.js:30`, `api/src/middleware/auth.ts:94` |
| 2 | Client requests scope `${clientId}/.default` (bare GUID) while the API validates `aud = api://{guid}` → every MSAL token fails `jwt.verify` | `client.js:61` |
| 3 | `acquireToken()` returns `false` on the MSAL path → after any 401 the client can **never** re-authenticate | `client.js:98-112` |
| 4 | API accepts app tokens | `auth.ts:94-102` |
| 5 | Raw bearer token printed to logs | `auth.ts:59` |
| 6 | Playback URL is **unsigned** whenever no account key is set → 403 on private containers | `blobStorage.ts:150-153` |
| 7 | CORS hardcoded to `localhost:5173` → packaged Electron and mobile blocked | `index.ts:23` |
| 8 | `express.json({limit:'500mb'})` exceeds App Service's ~30MB request cap | `index.ts:27` |
| 9 | `library.json` read-modify-write without ETag → concurrent clients lose writes | `blobStorage.ts:65-93` |
| 10 | Blob path embeds an unescaped filename → a `/` in a filename writes a nested path | `blobStorage.ts:103` |
| 11 | Prod `AZURE_API_ISSUER` was the literal placeholder `https://login.microsoftonline.com/your_tenant/v2.0` → every prod token rejected | App Service settings |
| 12 | Prod had no `AZURE_CLIENT_SECRET` and no account key → `blobStorage.ts:32` throws; **prod storage is entirely non-functional** | App Service settings |
| 13 | `EurydiceApiTest` points at app registration `ef5f237a-…`, which **does not exist** in the tenant | App Service settings |
| 14 | `EurydiceApiTest`'s `AZURE_STORAGE_ACCOUNT_KEY` was the literal string `AZURE_STORAGE_ACCOUNT_KEY` | App Service settings |
| 15 | Deploy artifact is `api/dist` only — no `package.json`, no ffprobe → **prod scans silently produce 0 tracks** (`services/library.ts:68` swallows the error) | `.github/workflows/main_eurydiceapitest.yml` |
| 16 | `api-deploy.yml` only lints and tests; there is no staging/production pipeline | `.github/workflows/` |
| 17 | The deploy artifact was `api/dist` only — no `package.json`, no dependencies. App Service does not build on a zip deployment, so the app started and died on `Cannot find module 'dotenv/config'` | `.github/workflows/main_eurydiceapitest.yml` |
| 18 | App Service does not resolve Key Vault references on these apps — the reference string reaches the container unchanged. The API resolves them itself using its managed identity | `api/src/services/secrets.ts` |
| 19 | `EurydiceApiTest` pointed at app registration `ef5f237a-…`, which does not exist in the tenant; repointed to `EurydiceAppTest` | App Service settings |

### 2.3 Dead code (unreachable)

`Player.jsx` is never rendered (`App.jsx` renders `PlayerBar`), which orphans `TrackList.jsx`, `src/main/library.js`, `certAuth.js`, `scripts/clear-library.js`, and the entire `library:*` / `playlist:*` IPC surface. The renderer is 100% HTTP.

### 2.4 CI/CD

`api-deploy.yml` → lint + test only. `main_eurydiceapitest.yml` → builds `api/dist` and deploys to `EurydiceApiTest`, slot `Production`. No container image, no approval gate, no staging.

## 3. Target architecture

```
┌────────────────────────────────────────────────────────────────────┐
│ apps/desktop (Electron + React Native Web)                         │
│ apps/mobile  (Expo, iOS + Android)                                 │
│   └─ packages/ui    shared components (RN primitives + RN Web)      │
│   └─ packages/core  API client, auth, types, domain logic          │
└───────────────────────────┬────────────────────────────────────────┘
                            │ HTTPS + Bearer (Entra user JWT)
┌───────────────────────────▼────────────────────────────────────────┐
│ Azure API — Express + TS on App Service                           │
│   validate user token → derive userAlias → scope every operation   │
│   ETag-conditional library.json · ULID ids · SAS issuance          │
└───────────────────────────┬────────────────────────────────────────┘
                            │ service identity (container create)
                            │ account key from Key Vault (SAS signing, interim)
┌───────────────────────────▼────────────────────────────────────────┐
│ Blob Storage                                                      │
│   user-{alias}/library.json                                       │
│   user-{alias}/tracks/{ulid}/audio                                │
└────────────────────────────────────────────────────────────────────┘
```

## 4. Auth model

**End-to-end user identity, zero user-visible ceremony.** The user clicks "Sign in with Microsoft", completes Entra's own page in a system browser (Electron) or native broker (mobile), and returns. No tokens, keys, or codes are ever shown or entered by the user.

- **Client** — MSAL user login. The only token the client holds is an API-scoped access token.
- **API** — validates the token, requires a *user* token (`idtyp=user`, real `oid`), rejects app tokens, and derives `userAlias` (§5).
- **Storage** — the API reaches each user's container using the service identity, and issues short-lived SAS URLs to clients for direct upload/playback. See §6 and §7.

**Secrets.** The pepper and the storage account key live in Key Vault and are referenced from the app settings. App Service's own Key Vault reference resolution does not work on these apps — the reference string reaches the container unchanged — so **the API resolves the references itself at startup**, using its managed identity (`api/src/services/secrets.ts`). A reference that cannot be resolved stops the app with an explicit reason rather than starting with the wrong value.

**Removed:** device-code ("cert") auth, `src/main/certAuth.js`, the `auth:get-token` / `auth:is-cert-auth` IPC channels, and the app-token `oid = appid` fallback.

**Required Entra setup** — app registration needs a delegated API scope matching the audience (`api://{clientId}/.default`); redirect URIs for `http://localhost:5173` (dev), `eurydice://auth` (packaged desktop), and `msauth://<bundle-id>://auth` (mobile), plus the registered iOS bundle id / Android package. **The Azure Storage delegated permission is not required** under the current storage model.

## 5. Identifier policy

1. **The Entra `oid` never leaves the API process.** The API computes
   `userAlias = base32(HMAC-SHA256(pepper, oid)).slice(0, 12)`
   and uses it for container names, logs, and every client-visible surface. The pepper is a dedicated Key Vault secret (`EurydiceAliasPepper`), **independent of the storage account key** so that key rotation cannot change aliases and orphan containers.
2. **Resource IDs are ULIDs**, prefixed `t_` (track) and `p_` (playlist) — e.g. `t_01ARZ3NDEKTSV4RRFFQ69G5FAV`. Opaque, time-sortable, not GUIDs, never rendered.
3. **No client ever receives a storage credential** — only short-lived SAS URLs scoped to a single blob.
4. **Enforced by test:** authenticate, call every endpoint, and assert no response body, header, or returned URL contains the raw `oid`.

> This closed a live leak: playback URLs previously embedded `user-{oid}`, putting the user's Entra object ID in every URL the client received.

## 6. Storage model

- **One container per user**, `user-{alias}`, created on demand by the service identity (Storage Blob Data Owner).
- **Blob layout** `tracks/{trackId}/audio` — server-controlled path; the original filename lives in `library.json` metadata as `originalFilename` and is the title fallback when ffprobe returns nothing.
- **Metadata** `library.json` per user, written with **ETag / `If-Match`** so concurrent clients cannot clobber each other.
- **Access** all metadata I/O sits behind a `LibraryRepository` interface; `BlobLibraryRepository` is the only implementation, so a future move to Table Storage or Cosmos DB is a server-side swap that leaves the REST contract and every client untouched.
- **IDs** ULIDs, minted server-side for now, client-mintable later (§ roadmap P6).
- **Upload** two-phase: `POST /api/library/uploads` returns a short-lived write SAS; the client PUTs straight to Blob; `POST /api/library/tracks/finalize` runs ffprobe and writes metadata.

## 7. Keyless storage (planned)

**Interim.** The storage account key lives in Key Vault and is used **only** to sign SAS URLs — never for reads, never for writes outside signed scopes, never in app settings or the repo. It is explicitly temporary.

**Target — no long-lived storage credential.** The API signs its own short-lived URLs and streams audio itself:

```
GET /api/audio/:trackId/stream?exp=<epoch>&sig=<hmac(pepper, trackId, exp)>
    → verify HMAC → read blob with the managed identity → stream with Range/206 support
```

Why this is the right successor:

- Needs **no** account key, **no** user-delegation key, **no** per-user RBAC grants, and **no** delegated-permission change to the Entra registrations — so no privileged grantor process is required.
- It fits the existing player: `useAudioPlayer.js:172` assigns `audio.src` directly, so a self-signed URL is exactly the shape the client already handles; no `Authorization` header needed.
- The signature covers `trackId` and expiry, so it cannot be widened to another user's track, and it expires in minutes.

Cost: all audio bytes traverse the API (egress and CPU) rather than streaming straight from Blob. Acceptable for a personal library; at scale, front it with a CDN.

**Uploads are the harder half.** A write SAS also needs a key, so keyless uploads mean either:

- **User-delegation SAS** — the client obtains a storage-scoped token and the API signs with the user's delegation key. Clean, but it reintroduces the RBAC-grantor problem (each user needs a role scoped to their own container, and account-wide roles would let any user enumerate and read other users' containers).
- **Chunked uploads through the API** — no SAS at all, but App Service's ~30MB request cap forces chunking and resumability.

Sequencing: keyless **playback** first, keyless **uploads** later.

## 8. Mobile strategy

Expo (iOS + Android) plus React Native Web for desktop, so one component codebase serves both.

| Concern | Desktop | Mobile |
|---|---|---|
| Sign-in | MSAL popup in the system browser | Native broker / `expo-auth-session` system browser |
| Files | directory picker → upload each file | `expo-document-picker`, one at a time |
| Playback | RN Web `<audio>` | native audio; background playback needs a native module |
| Redirect | `http://localhost:5173` | `msauth://<bundle-id>://auth` deep link |

Shared: `packages/ui` (components), `packages/core` (API client, auth abstraction, types, domain logic). Platform-specific: file access, audio, auth interaction.

## 9. Repository layout

```
eurydice/
├── api/                    # Express + TS API (unchanged location)
├── packages/
│   ├── core/               # API client (runtime-injected config), AuthProvider interface, types
│   ├── ui/                 # shared components, RN primitives + StyleSheet
│   └── theme/              # design tokens replacing styles.css
├── apps/
│   ├── desktop/            # Electron main + React Native Web shell
│   └── mobile/             # Expo app
└── shared/                 # folded into packages/core
```

## 10. API contract changes

| Change | Today | After |
|---|---|---|
| Track / playlist IDs | `number` | ULID string (`t_…` / `p_…`) |
| `POST /api/library/scan` (base64 JSON body) | present | replaced by `POST /api/library/uploads` + `POST /api/library/tracks/finalize` |
| `GET /api/audio/:trackId/url` | signed only when an account key is present; unsigned otherwise | always signed; later replaced by the HMAC stream URL (§7) |
| `GET /api/me` | — | `{ alias, name, email }` — **never the oid** |
| Playback URL | contains `user-{oid}` | contains `user-{alias}` |
| `DELETE /api/library/tracks/:id` | 400 on non-integer | 400 on non-ULID |
| Error bodies | everything flattened to 500 | 401 / 403 / 404 / 409 with a typed shape |

## 11. Roadmap

| Phase | Scope | Done when |
|---|---|---|
| **P0** | Merge the design docs; delete `DesignDoc.md` | this file is canonical |
| **P1** | Real user auth: remove device-code; fix the scope contract, `acquireToken()` re-auth, app-token rejection; `userAlias` + `/api/me`; stop logging tokens; env-driven CORS; delete dead code | two Entra users see disjoint libraries; the oid-leak test passes |
| **P1.5** | Deployment remediation: KV references; repoint `EurydiceApiTest` off the non-existent registration; make credential selection config-driven rather than `NODE_ENV`-driven; ship a container image with ffprobe | prod and test both complete a scan and play a track |

**Deployment artifact.** The web app runs `npm start` straight from the deployed folder. App Service does not run a build for a zip deployment, so the artifact must carry its own dependencies: `package.json`, `dist/` and `node_modules` (production only). The Oryx build must stay disabled — it runs `npm run build`, which cannot succeed without the TypeScript sources, and it installs the dev dependencies on every deployment.

**P1.5 status.** Done: the artifact is correct, both apps start, Key Vault references resolve through the managed identity, the issuer and audience are correct in both environments, and the managed identities can create their per-user containers. Remaining: ffprobe on the server (P5), and a scan against a real user to confirm metadata extraction end to end.
| **P2** | API hardening: ETag writes, `LibraryRepository`, ULIDs, `tracks/{ulid}/audio`, direct-to-blob upload, error taxonomy, zod validation, container caching | two clients can write concurrently without loss |
| **P3** | Monorepo: `packages/core` → `packages/ui` → `apps/desktop` → `apps/mobile` | desktop builds from the workspace and still passes its tests |
| **P4** | Mobile: Expo auth, document picker, native audio | a phone can sign in, scan, and play |
| **P5** | CI/CD: container image with ffmpeg, staging slot, production approval gate, Electron build | a PR deploys a working API that can extract metadata |
| **P6** | Offline support (deferred) | — |
| **P7** | **Keyless storage** (§7): HMAC-signed streaming for playback, then chunked uploads | no long-lived storage credential remains |

## 12. Decisions

| Question | Decision | Status |
|---|---|---|
| Storage abstraction | One container per user (`user-{alias}`) | superseded: was `users/{oid}/` paths in one shared container |
| Container creation | Service identity creates the container | active |
| Storage credential | Storage account key from Key Vault, SAS signing only | **interim — superseded by §7 keyless** |
| Alias pepper | Dedicated Key Vault secret, independent of the account key | active |
| Identifiers | ULIDs, opaque, never rendered | active |
| User identity | `userAlias`; the oid never leaves the API | active |
| Authentication | Entra ID via MSAL, user tokens only; device-code removed | active |
| Backend hosting | Azure App Service | active |
| API language | Node.js + Express + TypeScript | active |
| Mobile | Expo + React Native Web, npm-workspaces monorepo | active |
| Metadata store | Blob `library.json` behind a `LibraryRepository` interface | active |
| Offline support | Deferred to P6 | active |
| CI/CD PR previews | Auto-deploy to a staging slot | planned (P5) |
| Production deploys | Manual approval gate | planned (P5) |
| Electron builds in CI | Deferred | active |
| ~~Config split per environment~~ | ~~`config/default.ts\|staging\|production.ts`~~ | superseded: a flat `config/index.ts`; credential selection becomes config-driven in P1.5 |
| ~~Electron in `electron/`~~ | ~~new Electron project structure~~ | superseded: main process stays in `src/main/` |

## 13. Risks and open questions

- **ffprobe on App Service** — the deploy ships no binary and no `package.json`; scans silently return zero tracks. P5 must ship a container image with ffmpeg.- **App Service request cap** — the current 500MB JSON body limit is above the platform's ~30MB cap; direct-to-blob upload (P2) removes the dependency.
- **OBO was rejected** — per-user delegation would require per-container role assignments and a privileged grantor, with no change in user-facing experience. Documented here so it is not re-litigated.
- **Entra registrations** — client ids in circulation: `890f0c0b-…` (dev, `EurydiceAppTest`), `8cbb8b45-…` (prod, `EurydiceAppProd`), `ef5f237a-…` (referenced by `EurydiceApiTest`, does not exist). The client build must target the right one per environment.
- **Audio streaming through the API (§7)** trades egress for keylessness; revisit if usage grows.
- **Offline** needs client-mintable IDs — ULIDs are chosen partly to keep that door open.
