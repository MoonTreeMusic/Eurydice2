# Eurydice Architecture Design Doc

*Last updated 2026-12-10. Supersedes `DesignDoc.md` (deleted — it was a near-duplicate of this file with un-fenced diagrams that rendered as broken ASCII art).*

## 1. Status

Desktop music player with a cloud backend. Electron + React on the desktop, Expo + React Native on mobile, one Express API on Azure App Service, per-user Azure Blob Storage.

Auth is user-facing (Entra ID sign-in) and **is implemented**: MSAL user login, application tokens rejected, the `oid` mapped to an opaque alias that never leaves the API (§4, §5). The next piece of work is the **account model** — how a new person obtains access to the app (§14).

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

Status was re-verified on 2026-12-12 against the code on `main` and the live App Service settings for both `EurydiceApiTest` and `EurydiceApiProd`. The Location column points at where the relevant code is **now**; the Issue column describes the original deviation and is kept as written.

| # | Issue | Location | Status |
|---|---|---|---|
| 1 | Local dev uses **device-code app auth**, not user auth. The client prefers it whenever `AZURE_CLIENT_ID`/`AZURE_TENANT_ID` are set (they are) → the API receives an *app* token and maps `oid = appid`, so every "user" shares one container | `api/src/middleware/auth.ts:114`; `src/main/certAuth.js` removed | **closed** — the device-code path and `certAuth.js` are gone (P1) |
| 2 | Client requests scope `${clientId}/.default` (bare GUID) while the API validates `aud = api://{guid}` → every MSAL token fails `jwt.verify` | `src/renderer/api/client.js:37`, `api/src/middleware/auth.ts:99` | **closed** — the client requests `api://{guid}` and the API validates the same value (§4) |
| 3 | `acquireToken()` returns `false` on the MSAL path → after any 401 the client can **never** re-authenticate | `src/renderer/api/client.js:114` | **closed** — a silent failure falls back to an interactive popup |
| 4 | API accepts app tokens | `api/src/middleware/auth.ts:114` | **closed** — app tokens are rejected outright |
| 5 | Raw bearer token printed to logs | `api/src/middleware/auth.ts:105` | **closed** — no call site writes a token |
| 6 | Playback URL is **unsigned** whenever no account key is set → 403 on private containers | `api/src/services/blobStorage.ts:286` | **closed** — the account key resolves from Key Vault; §7 removes the dependency |
| 7 | CORS hardcoded to `localhost:5173` → packaged Electron and mobile blocked | `api/src/index.ts:23` | **open (environment)** — the code reads `CORS_ORIGINS`, but neither app sets it, so both fall back to the dev origins. A packaged Electron app loads over `file://` and sends `Origin: null`, which that list cannot match |
| 8 | `express.json({limit:'500mb'})` exceeds App Service's ~30MB request cap | `api/src/index.ts:57` | **closed** — the limit is `MAX_REQUEST_BODY_SIZE`, defaulting to 30mb to match the platform cap |
| 9 | `library.json` read-modify-write without ETag → concurrent clients lose writes | `api/src/services/blobStorage.ts:187` | **open** — P2. The access registry (§14.4) deliberately avoids repeating it, one blob per item |
| 10 | Blob path embeds an unescaped filename → a `/` in a filename writes a nested path | `api/src/services/filenames.ts:10`, `api/src/services/blobStorage.ts:250` | **closed** — `sanitizeFilename` keeps only the last path segment |
| 11 | Prod `AZURE_API_ISSUER` was the literal placeholder `https://login.microsoftonline.com/your_tenant/v2.0` → every prod token rejected | App Service settings | **closed** — both apps carry the real tenant issuer |
| 12 | Prod had no `AZURE_CLIENT_SECRET` and no account key → `blobStorage.ts:32` throws; **prod storage is entirely non-functional** | App Service settings | **closed** — the managed identity resolves the account key from Key Vault |
| 13 | `EurydiceApiTest` points at app registration `ef5f237a-…`, which **does not exist** in the tenant | App Service settings | **closed** by #19 |
| 14 | `EurydiceApiTest`'s `AZURE_STORAGE_ACCOUNT_KEY` was the literal string `AZURE_STORAGE_ACCOUNT_KEY` | App Service settings | **closed** — both apps reference Key Vault |
| 15 | Deploy artifact is `api/dist` only — no `package.json`, no ffprobe → **prod scans silently produce 0 tracks** (`services/library.ts:68` swallows the error) | `.github/workflows/main_eurydiceapitest.yml` | **partial** — the artifact now carries `package.json` and production dependencies (#12), but ffprobe is still missing, so scans still return zero tracks (P5) |
| 16 | `api-deploy.yml` only lints and tests; there is no staging/production pipeline | `.github/workflows/` | **open** — P5. `EurydiceApiProd` is deployed by hand rather than by CI, so its deployed version is untracked, and it already carries `ACCESS_REQUEST_ENABLED=true` — inert until it is redeployed with the account model |
| 17 | The deploy artifact was `api/dist` only — no `package.json`, no dependencies. App Service does not build on a zip deployment, so the app started and died on `Cannot find module 'dotenv/config'` | `.github/workflows/main_eurydiceapitest.yml` | **closed** — the artifact carries its dependencies, and the upload path now actually reaches the app (#12) |
| 18 | App Service does not resolve Key Vault references on these apps — the reference string reaches the container unchanged. The API resolves them itself using its managed identity | `api/src/services/secrets.ts:136` | **closed** — it resolves them at startup and exits with a reason if it cannot |
| 19 | `EurydiceApiTest` pointed at app registration `ef5f237a-…`, which does not exist in the tenant; repointed to `EurydiceAppTest` | App Service settings | **closed** — verified live: `AZURE_CLIENT_ID` is `890f0c0b-…` |

Still open: **#7** (CORS origins are not set on either app), **#9** (ETag writes → P2), **#15** (ffprobe on the server → P5) and **#16** (staging/production pipeline → P5).

### 2.3 Dead code (unreachable)

The dead code this section used to list has been removed: `Player.jsx`, `TrackList.jsx`, `src/main/library.js`, `src/main/certAuth.js` and `scripts/clear-library.js` no longer exist, along with the `library:*` / `playlist:*` IPC surface. The renderer is 100% HTTP, and `src/main/main.js` only opens a window.

### 2.4 CI/CD

`api-deploy.yml` → lint + test only. `main_eurydiceapitest.yml` → assembles the deployment artifact (`package.json`, `package-lock.json`, `dist/` and production `node_modules`) and deploys it to `EurydiceApiTest`, slot `Production`. No container image, no approval gate, no staging, and `EurydiceApiProd` is not deployed by CI at all.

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

**Required Entra setup** — **one app registration per environment serves as both the MSAL client and the API resource**: `VITE_AZURE_CLIENT_ID` and `AZURE_CLIENT_ID` are the same GUID, and the audience is `api://{thatGuid}` (§13). Redirect URIs for `http://localhost:5173` (dev), `eurydice://auth` (packaged desktop), and `msauth://<bundle-id>://auth` (mobile), plus the registered iOS bundle id / Android package.

The client requests the **bare resource URI**, not a named scope: `src/renderer/api/client.js` builds `scopes: [VITE_AZURE_API_AUDIENCE]`, which resolves to every statically configured delegated permission on the resource. **No delegated scope is declared, and none is needed** — the API validates the signature, `aud`, `iss` and the algorithm and rejects app tokens, but never inspects `scp` (`api/src/middleware/auth.ts`), so a token with the right audience and no scopes is accepted. There is therefore nothing for admin consent to grant, and "My APIs" lists nothing because a registration does not list itself.

**The Azure Storage delegated permission must not be granted** under the current storage model. It was left over from the rejected OBO design (§13) and has been removed from the registration; re-adding it would give the app a standing, tenant-wide delegated grant to Storage on behalf of every signed-in user, for a code path that stays dead while the managed identity or the account key is configured.

**Sign-up is invite-only.** The tenant does **not** enable self-service sign-up, so a new person cannot exist in Entra until an administrator creates or invites their account. The app therefore offers an *access request* flow rather than a sign-up form, and the tenant membership is the primary gate — see §14.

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
| `GET /api/me` | — | `{ alias, name, email, provisioned, accountCreatedAt }` — **never the oid** |
| Playback URL | contains `user-{oid}` | contains `user-{alias}` |
| `DELETE /api/library/tracks/:id` | 400 on non-integer | 400 on non-ULID |
| Error bodies | everything flattened to 500 | 401 / 403 / 404 / 409 with a typed shape |
| `POST /api/access-requests` | — | request access — unauthenticated, rate-limited (§14.3) |

## 11. Roadmap

| Phase | Scope | Done when |
|---|---|---|
| **P0** | Merge the design docs; delete `DesignDoc.md` | this file is canonical |
| **P1** | Real user auth: remove device-code; fix the scope contract, `acquireToken()` re-auth, app-token rejection; `userAlias` + `/api/me`; stop logging tokens; env-driven CORS; delete dead code | two Entra users see disjoint libraries; the oid-leak test passes |
| **P1.5** | Deployment remediation: KV references; repoint `EurydiceApiTest` off the non-existent registration; make credential selection config-driven rather than `NODE_ENV`-driven; ship a container image with ffprobe | prod and test both complete a scan and play a track |

**Deployment artifact.** The web app runs `npm start` straight from the deployed folder. App Service does not run a build for a zip deployment, so the artifact must carry its own dependencies: `package.json`, `dist/` and `node_modules` (production only). The Oryx build must stay disabled — it runs `npm run build`, which cannot succeed without the TypeScript sources, and it installs the dev dependencies on every deployment.

**P1.5 status.** Done: the artifact is correct, both apps start, Key Vault references resolve through the managed identity, the issuer and audience are correct in both environments, and the managed identities can create their per-user containers. Remaining: ffprobe on the server (P5), and a scan against a real user to confirm metadata extraction end to end.

| **P1.6** | Account model: access requests, admin approval, access gate, first-login provisioning, `preferred_username` fallback (§14) | a new user can request access from the app, an admin approves it, and their library is provisioned on first sign-in |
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
| Account model | Invite-only: request in-app, admin approves, admin invites in Entra | active (§14) |
| Tenant self-service sign-up | **Disabled** — the tenant stays closed and membership is granted by invitation | active |
| Access approval store | Shared blob container `eurydice-access`, keyed by hashed email | active |
| Approval binding | By **email**, not alias — the requester has no Entra identity yet | active |
| Revocation | Delete the approval blob; the Entra account is left untouched | planned (P1.6) |
| Entra invitation | Manual in the Entra admin centre; Graph automation deferred | active |

## 13. Risks and open questions

- **ffprobe on App Service** — the deploy ships no binary and no `package.json`; scans silently return zero tracks. P5 must ship a container image with ffmpeg.
- **App Service request cap** — the request body limit is `MAX_REQUEST_BODY_SIZE`, defaulting to 30mb to match the platform's ~30MB cap, so express rejects an oversized scan with a clear 413 before the platform does. Direct-to-blob upload (P2) removes the dependency.
- **OBO was rejected** — per-user delegation would require per-container role assignments and a privileged grantor, with no change in user-facing experience. Documented here so it is not re-litigated.
- **Entra registrations** — client ids in circulation: `890f0c0b-…` (dev, `EurydiceAppTest`), `8cbb8b45-…` (prod, `EurydiceAppProd`), `ef5f237a-…` (referenced by `EurydiceApiTest`, does not exist). The client build must target the right one per environment. **Each registration is both the MSAL client and the API resource** — `VITE_AZURE_CLIENT_ID` and `AZURE_CLIENT_ID` are the same GUID — so there is no second registration to grant consent against (§4, §14.10).
- **Audio streaming through the API (§7)** trades egress for keylessness; revisit if usage grows.
- **Offline** needs client-mintable IDs — ULIDs are chosen partly to keep that door open.
- **The access-request endpoint is unauthenticated** (§14.7) — it is a write vector on shared storage and needs its own rate limits, body cap, domain restriction and kill switch.
- **The shared access container holds email addresses** — the one place where the alias model (§5) does not protect a personal identifier.
- **Approval is bound to an email address** — a user who signs in with a different address than the one they requested with is rejected until an admin approves that address.

---

## 14. Account model

*Implemented — this section is the design of record for **P1.6**. Steps 1–4 of §14.13 are in place; the gate is opt-in via `ACCESS_REQUEST_ENABLED` and is not applied at all while that is false. Revocation and Graph-driven invitations (§14.9) are not implemented.*

### 14.1 What "create an account" means

Eurydice has no user database and never will: the Entra `oid` is the only identity (§5) and no password is ever handled by the app. A user "creates an account" by being **invited into the Entra tenant**, and the app provisions their library on their first authenticated request.

The tenant stays **closed**. Self-service sign-up (SSPR) is **not** enabled, and the app registrations remain *Accounts in this organizational directory only*. Two consequences shape everything below:

1. A new person cannot sign in until an administrator has created or invited their Entra account. The app therefore cannot self-serve sign-up; it can only **request access**.
2. Because membership in the tenant is granted by an administrator, tenant membership is the primary gate. The application-level gate (§14.5) exists to make approval explicit, revocable and auditable.

The alternative designs were considered and rejected:

| Design | Rejected because |
|---|---|
| Tenant self-service sign-up (SSPR) | Lets anyone who reaches the sign-up page become a tenant member; the allowlist then becomes load-bearing rather than advisory. |
| Multi-tenant app + "Any Microsoft account" | Requires the API to validate tokens from an unbounded set of tenants (§4), widening the attack surface for no benefit at this scale. |
| Eurydice-local accounts (email + password) | Contradicts §4 and §5, and introduces password storage, reset and verification flows into a client that currently has none. |

### 14.2 Flow

| # | Actor | Action | Result |
|---|---|---|---|
| 1 | person | `POST /api/access-requests` | API writes `requests/{id}.json`, returns `{ id, status: 'pending' }` |
| 2 | admin | `GET /api/admin/access-requests` | API lists the pending requests |
| 3 | admin | `POST /api/admin/access-requests/:id/approve` | API writes `approvals/{hash}.json` |
| 4 | admin | Entra admin centre — invite the person | Entra emails the account details |
| 5 | person | polls `GET /api/access-requests/:id` | status becomes `approved` |
| 6 | person | signs in with Microsoft | Entra issues a user token for the tenant |
| 7 | person | `GET /api/library/tracks` (Bearer) | gate passes → container and library provisioned (§14.6) |

Steps 3 and 4 are separate actions: the application records the approval, and either a human or Graph (§14.9) performs the invitation. The requester is told to expect an email — the app itself sends none.

### 14.3 API surface

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/api/access-requests` | none | Request access. Returns `{ id, status: 'pending' }`. |
| GET | `/api/access-requests/:id` | none | Poll status: `pending` \| `approved` \| `rejected`. |
| GET | `/api/admin/access-requests` | admin | List pending requests. |
| POST | `/api/admin/access-requests/:id/approve` | admin | Approve — writes the approval blob. |
| POST | `/api/admin/access-requests/:id/reject` | admin | Reject — clears the request. |

"An admin" is a signed-in user whose address is listed in `ACCOUNT_ADMIN_EMAILS`. The admin authenticates exactly like any other user; there is no separate admin credential and no separate admin token.

The request id is a random UUID. `GET /api/access-requests/:id` returns only the status, never the address, so possession of the id is what authorises seeing it.

### 14.4 Access registry

One blob per item, so no read-modify-write race exists — the `library.json` race (§2.2 #9) is deliberately not repeated here:

```
eurydice-access/
  requests/{uuid}.json      { id, email, note, requestedAt, status }
  approvals/{sha256}.json   { email, approvedAt, approvedBy }
```

`eurydice-access` is a **shared** container, not a per-user one: the requester has no Entra account yet, so there is no alias to namespace by. It is created on demand by the managed identity, the same way `user-{alias}` containers are (`api/src/services/blobStorage.ts:78`).

Blob names are the hex SHA-256 of the normalised (trimmed, lowercased) address, so a container listing does not disclose who asked. The address itself lives in the blob body.

### 14.5 The access gate

A new middleware, applied **after** `authMiddleware` and **before** every route handler, so a rejected user never reaches `ensureUserContainer` and no container is ever created for them.

A request passes when the caller's normalised address (`preferred_username || email || upn`) is either

- listed in the static `ACCOUNT_ALLOWLIST`, or
- present in the approval store (§14.4).

Otherwise the response is `403 { error: 'AccountNotAllowed' }` — deliberately distinct from 401, so the client can say "waiting for approval" instead of "please sign in again".

Two details that are easy to get wrong:

- **`preferred_username` is required.** v2.0 tokens rarely carry `upn`, and often carry no `email` either; `preferred_username` is the reliable claim. The chain is `resolveTokenAddress` in `api/src/middleware/auth.ts` — `preferred_username || email || upn` — covered by `authAddress.test.ts`. Without the first term both the gate and `/api/me` would lose the address for many users.
- **Approval lookups are not cached.** Every gated request reads the access container, so the approval store sits on the hot path; the global per-IP limiter bounds it. A short-lived in-memory set, invalidated on approve, would take that storage read off ordinary API calls — not implemented.

### 14.6 First-login provisioning

`ensureAccount(alias, token)` is idempotent: if `library.json` is absent it creates the container and writes the initial library — `tracks: []`, `playlists: []`, `settings: { accountCreatedAt, schemaVersion: 1 }`, `nextId: 1`, `nextPlaylistId: 1` — and does nothing if the blob already exists.

`GET /api/me` (`api/src/index.ts:65`) gains `provisioned` and `isAdmin` alongside the existing `alias`, `name` and `email`. The change is additive; the oid is still never returned. `provisioned` is `false` only on the request that created the account, which drives the first-scan welcome state (§14.8), and `isAdmin` reports whether the caller's address is in `ACCOUNT_ADMIN_EMAILS` so the client can show admin affordances only to administrators. `accountCreatedAt` is written into `library.json` settings by `ensureAccount` and is not part of the response.

### 14.7 Abuse controls

`POST /api/access-requests` is unauthenticated and writes to storage, so it gets its own limits rather than the global one (600 per 5 minutes, `api/src/index.ts:39`):

| Control | Value |
|---|---|
| Rate limit | 5 per hour and 20 per day per IP |
| Body size | 4 KB for this route only |
| Validation | `zod` — email format, note ≤ 500 characters, control characters stripped |
| Domain restriction | `ACCESS_REQUEST_ALLOWED_DOMAINS` (optional) |
| Kill switch | `ACCESS_REQUEST_ENABLED` |

The response is the same shape whether or not the address is already approved or already a tenant member, so the endpoint cannot be used to probe who has an account. The status endpoint tells the truth, but only to a holder of the unguessable id.

### 14.8 Client behaviour

- The login screen (`src/renderer/App.jsx:242`) gains a **"Request access"** link that opens a small form — address, optional note.
- After submitting, the client polls `GET /api/access-requests/:id` (bounded, e.g. 20 minutes) and switches to "You've been approved — sign in now" when the status changes. The id is kept in `localStorage` so the request survives an app restart.
- The API client's error handling (`src/renderer/api/client.js:209-218`) collapses every non-OK response into one generic message; `403 AccountNotAllowed` must be split out so a signed-in-but-not-approved user sees the pending screen rather than an error toast.
- `/api/me` reporting `provisioned: false` drives a welcome state that prompts for the first scan.

No external browser is involved, so the Electron main process needs no change: there is no sign-up page to open in the system browser.

### 14.9 Entra invitation

Approval and invitation are separate steps, and the invitation is manual: the administrator creates the user in the Entra admin centre (or sends a guest invitation) and Entra emails them the account details. A guest of the tenant signs in against the same single-tenant authority and receives a token whose `tid` is the resource tenant, so the existing validation (§4) applies unchanged.

Automating the invitation with Graph `POST /v1.0/invites` is deferred. It would need a new **application** permission (`User.ReadWrite.All`) with admin consent, and `AZURE_CLIENT_SECRET` would have to be added to `hydrateSecrets` (`api/src/services/secrets.ts:136`), which currently resolves only the alias pepper and the storage account key. Graph must never be called from the unauthenticated request endpoint — only from the admin-only approve endpoint.

### 14.10 Entra configuration

| Setting | Value | Why |
|---|---|---|
| The app registration (per environment) | Supported account types = *Accounts in this organizational directory only* | keeps the tenant closed |
| The enterprise application | *User assignment required: No* | otherwise every invited guest needs a manual assignment first |
| The app registration | **No** delegated scope on `api://{clientId}` | the client requests the bare resource URI and the API never inspects `scp`, so there is nothing to consent to (§4) |
| The app registration | **No** Azure Storage delegated permission | leftover from the rejected OBO design (§13); see §4 |
| Tenant | Self-service sign-up **off** | see §14.1 |

The earlier version of this table called for a delegated scope on `api://{clientId}` with tenant-wide admin consent, on the assumption that the client and the API were **separate** registrations and that an invited guest would otherwise fail with `AADSTS65001`. Neither holds: the registration is self-calling (§4), and with no declared permission there is nothing consent-gated. The consent requirement is only real if a delegated scope is added later — at which point "My APIs" will not help, because a registration does not list itself; use *APIs my organization uses*, or a Graph `oauth2PermissionGrants` POST.

### 14.11 Configuration keys

| Variable | Purpose |
|---|---|
| `ACCOUNT_ADMIN_EMAILS` | Addresses allowed to approve and reject requests |
| `ACCOUNT_ALLOWLIST` | Addresses pre-approved, bypassing the request flow |
| `ACCESS_REQUEST_ALLOWED_DOMAINS` | Optional domain restriction on requests |
| `ACCESS_REQUEST_ENABLED` | Kill switch for the request endpoint |

All four are app settings on the API and belong in `api/.env` locally. `validateConfig` (`api/src/config/index.ts:82`) should report an empty `ACCOUNT_ADMIN_EMAILS` while the request endpoint is enabled, since it would otherwise be unapprovable.

### 14.12 Tests

- **API** — request validation and rate limits; a request is written to `requests/{id}.json`; approve writes `approvals/{hash}.json`; a non-admin gets 403 on the admin routes; the gate passes for the static allowlist and for an approved address; the gate fails with 403 for an unknown address **and creates no container**; provisioning is idempotent; the oid appears in no response body, header or URL.
- **Client** — the request form submits and shows the pending state; the status flips to approved; a 403 renders the pending screen.
- **Regression** — `api/src/middleware/auth.test.ts` and `api/src/services/identity.test.ts` continue to pass unchanged.

### 14.13 Implementation order

1. `preferred_username` fallback (`api/src/middleware/auth.ts`).
2. Access registry service and the admin endpoints.
3. The gate and `ensureAccount` provisioning.
4. The client request form and the pending/approved screens.
5. Graph-driven invitations, only if the manual step proves burdensome.
