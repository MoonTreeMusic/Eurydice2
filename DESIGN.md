# Eurydice Architecture Design Doc

*Last updated 2026-12-12.*

## 1. Status

Desktop music player with a cloud backend. Electron + React on the desktop, Expo + React Native on mobile, one Express API on Azure App Service, per-user Azure Blob Storage.

Auth is user-facing (Entra ID sign-in): MSAL user login, application tokens rejected, and the `oid` mapped to an opaque alias that never leaves the API (§4, §5). Access is invite-only — a person requests access, an administrator approves it, and their library is provisioned on first sign-in (§14).

§2 describes what is built today. §3 onward describe the target design.

## 2. As-built today

### 2.1 API — `api/`

Express + TypeScript, `api/src/`. 21 routes: 20 under `/api/*` plus a public `GET /health`.

| Path | Handler | Auth |
|---|---|---|
| `/api/me` | GET → `{ alias, name, email, provisioned, isAdmin }` | user |
| `/api/library/tracks` | GET, PUT (upload one file), DELETE `tracks/:id` | user + gate |
| `/api/library/settings/:key` | GET, PUT | user + gate |
| `/api/playlists` | GET, POST, GET/PUT/DELETE `playlists/:id`, POST/DELETE/PUT `playlists/:id/tracks` | user + gate |
| `/api/audio/:trackId/url` | GET → `{ url, expiresAt }` | user + gate |
| `/api/audio/:alias/:trackId/stream` | GET → the audio, with Range support | signed URL (§7) |
| `/api/access-requests` | POST, GET `:id` | none (§14.3) |
| `/api/admin/access-requests` | GET, POST `:id/approve`, POST `:id/reject` | admin (§14.3) |

- **Auth** — `middleware/auth.ts` validates RS256 JWTs via JWKS, accepts v2.0 and v1.0 issuers, derives identity from `oid`.
- **Storage** — `services/blobStorage.ts`: one container per user, named `user-{alias}`; `library.json` + `tracks/{id}_{filename}` blobs.
- **Credentials** — priority: managed identity → storage account key → OBO → throw. Config-driven, not `NODE_ENV`-driven: the managed identity is used whenever `AZURE_MI_CLIENT_ID` is set.
- **Metadata** — `services/library.ts`; `library.json` holds `{ tracks, playlists, settings, nextId, nextPlaylistId }`, read-modify-written with **no ETag**.
- **ffprobe** — `services/ffprobe.ts`, server-side, at upload time only.
- **Config** — one flat `config/index.ts`, driven by environment variables.

### 2.2 Known deviations from intended behaviour

Verified 2026-12-12 against the code on `main` and the live App Service settings for both `EurydiceApiTest` and `EurydiceApiProd`.

| Issue | Location | Impact |
|---|---|---|
| `CORS_ORIGINS` is not set on either deployed app, so both fall back to the dev origins | `api/src/index.ts:23` | A packaged Electron app loads over `file://` and sends `Origin: null`, which that list cannot match, so the packaged build cannot call the API at all. The dev server is unaffected. |
| `library.json` is read-modify-written without an ETag | `api/src/services/blobStorage.ts:207` | Two clients writing at once lose one another's changes (P2). The access registry (§14.4) avoids this by using one blob per item. |
| `EurydiceApiProd` is deployed by hand, outside CI | `.github/workflows/` | Its deployed version is untracked. It already carries `ACCESS_REQUEST_ENABLED=true`, which is inert until it is redeployed with the account model. |
| A library written before resource ids were ULIDs has numeric track ids | `api/src/routes/library.ts` | `DELETE /api/library/tracks/:id` rejects a non-ULID id, so those tracks cannot be deleted. The tracks still play and still list. A library that predates the change has to be re-uploaded or deleted at the storage level. |

### 2.3 CI/CD

`api-deploy.yml` → lint + build + the API tests + the desktop tests. `main_eurydiceapitest.yml` → assembles the deployment artifact (`package.json`, `package-lock.json`, `dist/`, production `node_modules` and a static `ffprobe`) and deploys it to `EurydiceApiTest`, slot `Production`. No approval gate, no staging.

Code scanning is GitHub's own CodeQL default setup rather than a workflow file, so it runs on pull requests and on pushes to `main` with nothing in the repository to maintain. `main` is protected: `lint-and-test`, `Analyze (actions)` and `Analyze (javascript-typescript)` are required, and administrators are included.

The tests are two suites. The API suite runs under Node and covers `api/src`; the desktop suite covers `apps/desktop` and `packages/core` under jsdom. `npm test` at the repository root runs both, `npm run test:desktop` runs the second on its own, and CI runs each where it belongs.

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
- **Signing out** — the app header offers a sign out. It clears the whole MSAL cache, not one account's tokens, so no identity is left behind to sign in again on the next start, and the app returns to the sign-in screen with nothing of the previous account still on it.

**Secrets.** The pepper and the storage account key live in Key Vault and are referenced from the app settings. App Service's own Key Vault reference resolution does not work on these apps — the reference string reaches the container unchanged — so **the API resolves the references itself at startup**, using its managed identity (`api/src/services/secrets.ts`). A reference that cannot be resolved stops the app with an explicit reason rather than starting with the wrong value.

**Required Entra setup** — **one app registration per environment serves as both the MSAL client and the API resource**: `VITE_AZURE_CLIENT_ID` and `AZURE_CLIENT_ID` are the same GUID, and the audience is `api://{thatGuid}` (§13). Redirect URIs for `http://localhost:5173` (dev), `eurydice://auth` (packaged desktop), and `msauth://<bundle-id>://auth` (mobile), plus the registered iOS bundle id / Android package.

The client requests the resource's **default scope set**: `packages/core/src/api/config.js` derives `scopes: [<audience>/.default]`. A bare resource URI is not a valid scope — Entra splits it at the second slash, reads the resource as `api:/` and the remainder as a scope name, and answers `AADSTS500011` because no resource principal called `api:/` exists. The scope therefore has to name a permission on the resource, and `.default` resolves to the delegated permissions the client has configured against that resource: `access-as-user` (§14.10).

The API itself never inspects `scp` (`api/src/middleware/auth.ts`) — it validates the signature, `aud`, `iss` and the algorithm and rejects app tokens — so it accepts a token with the right audience whatever scope it carries. The scope matters to Entra, not to the API.

**The Azure Storage delegated permission must not be granted** under the current storage model. Granting it would give the app a standing, tenant-wide delegated grant to Storage on behalf of every signed-in user, for a code path that stays dead while the managed identity or the account key is configured.

**Sign-up is invite-only.** Entra admits nobody into the tenant by email validation from outside its verified domains, so a new person cannot exist in Entra until an administrator creates their account or the access-request flow invites them. The app therefore offers an *access request* flow rather than a sign-up form, and the tenant membership is the primary gate — see §14.

## 5. Identifier policy

1. **The Entra `oid` never leaves the API process.** The API computes
   `userAlias = base32(HMAC-SHA256(pepper, oid)).slice(0, 12)`
   and uses it for container names, logs, and every client-visible surface. The pepper is a dedicated Key Vault secret (`EurydiceAliasPepper`), **independent of the storage account key** so that key rotation cannot change aliases and orphan containers.
2. **Resource ids are ULIDs**, prefixed `t_` (track) and `p_` (playlist) — e.g. `t_01ARZ3NDEKTSV4RRFFQ69G5FAV`. Opaque, time-sortable, not GUIDs, never rendered.
3. **No client ever receives a storage credential** — only short-lived SAS URLs scoped to a single blob.
4. **Enforced by test:** authenticate, call every endpoint, and assert no response body, header, or returned URL contains the raw `oid`.

## 6. Storage model

- **One container per user**, `user-{alias}`, created on demand by the service identity (Storage Blob Data Owner).
- **Blob layout** `tracks/{trackId}/audio` — server-controlled: the track id and a fixed name, never the filename the client sent. The original filename is metadata on the track (`originalFilename`) and is the title fallback when ffprobe returns nothing. The content type comes from the extension rather than from the client, and is stored on the track as `mimeType`.
- **Metadata** `library.json` per user, read-modify-written with **no ETag** (§2.2).
- **IDs** ULIDs, minted server-side for now, client-mintable later (§ roadmap P6).
- **Upload** one request per file: `PUT /api/library/tracks?filename=…` carries the file's bytes as the body. The server reads the metadata with ffprobe, writes the blob and records the track. The bytes go through the API, so no storage credential is involved — the account key is not needed to add music.

A file uploaded again under the same name replaces the track that was there rather than appearing twice.

Uploads are capped by the request body limit (`MAX_REQUEST_BODY_SIZE`, 30mb by default). The client learns the cap and the supported formats from `/api/me`, so a file that is too large or of an unsupported type is never sent.

## 7. Keyless storage

**No long-lived storage credential.** The API signs its own short-lived URLs and streams audio itself:

```
GET /api/audio/:alias/:trackId/stream?exp=<epoch>&sig=<hmac(pepper, alias, trackId, exp)>
    → verify the signature → read the blob with the managed identity → stream with Range/206 support
```

- The pepper that derives a user's alias also signs the URL. A signature is therefore valid for one alias and one track only, and cannot be widened to another user's track by editing the URL.
- The URL carries its own authority, so the browser hands it straight to an audio element with no `Authorization` header — the shape the player already expects.
- The alias is in the URL because the API has to know which container to read, and the URL carries no token. The alias is not a secret: it is already on every client-visible surface.
- Range requests are served, so seeking works.
- `GET /api/audio/:trackId/url` still returns `{ url, expiresAt }`, so the client is unchanged. The URL it returns is now signed by the API rather than by Blob.

**Uploads need no credential either** (§6). The client sends the file's bytes to the API, and the API writes the blob with the managed identity.

The account key survives only as the **local-development fallback**, where there is no managed identity to read and write blobs with. Neither deployed app needs it.

Cost: all audio bytes traverse the API (egress and CPU) rather than streaming straight from Blob. Acceptable for a personal library; at scale, front it with a CDN.

The client asks for a URL for the whole queue up front, so the signature has to outlive a listen. It is issued for an hour (`STREAM_URL_EXPIRY_SECONDS`), the same window the Blob SAS used to have.

## 8. Mobile strategy

Expo (iOS + Android) plus React Native Web for desktop, so one component codebase serves both.

| Concern | Desktop | Mobile |
|---|---|---|
| Sign-in | MSAL popup in the system browser | Native broker / `expo-auth-session` system browser |
| Files | directory picker → upload each file | `expo-document-picker`, one at a time |
| Playback | RN Web `<audio>` | native audio; background playback needs a native module |
| Redirect | `http://localhost:5173` | `msauth.com.moorethanmusic.eurydice://auth` deep link |

Shared: `packages/ui` (components), `packages/core` (API client, auth abstraction, types, domain logic). Platform-specific: file access, audio, auth interaction.

## 9. Repository layout

```
eurydice/
├── api/                    # Express + TS API (unchanged location)
├── packages/
│   ├── core/               # API client (runtime-injected config), AuthProvider contract, types
│   ├── ui/                 # shared components (HTML today, RN primitives after the port)
│   └── theme/              # design tokens
├── apps/
│   ├── desktop/            # Electron main + renderer
│   └── mobile/             # Expo app
```

The repository is an npm workspace: `packages/*` and `apps/*` are the workspaces, `api/` keeps its own package and lockfile. The root holds the test tooling and the scripts that run the desktop app through the workspace.

The desktop app's renderer still renders HTML and its stylesheet still carries the class names. The React Native port replaces both, and `packages/ui` is where it happens: the components are already in one place, so the port is a change to them rather than a move.

## 10. API contract changes

| Change | Today | After |
|---|---|---|
| `GET /api/audio/:trackId/url` | returns an API-signed stream URL | unchanged |
| `library.json` writes | read-modify-write, no ETag | ETag / `If-Match`, so two clients cannot clobber each other |
| Error bodies | typed 400 / 401 / 403 / 404 / 429 / 500 | same shape, plus 409 for conflicting writes |

## 11. Roadmap

| Phase | Scope | Done when |
|---|---|---|
| **P2** | API hardening: ETag writes, `LibraryRepository`, error taxonomy, zod validation across the routes, container caching | two clients can write concurrently without loss |
| **P4** | Mobile: Expo auth, document picker, native audio | a phone can sign in, scan, and play |
| **P5** | CI/CD: staging slot, production approval gate, Electron build | a PR deploys to a staging slot behind an approval gate |
| **P6** | Offline support (deferred) | — |
| **P7** | **Keyless storage** (§7): HMAC-signed streaming for playback, then chunked uploads | no long-lived storage credential remains |

**Deployment artifact.** The web app runs `npm start` straight from the deployed folder. App Service does not run a build for a zip deployment, so the artifact must carry its own dependencies: `package.json`, `dist/` and `node_modules` (production only). The App Service images do not ship ffmpeg, so the artifact carries a static `ffprobe` as well, and `FFPROBE_PATH` points at it. The Oryx build must stay disabled — it runs `npm run build`, which cannot succeed without the TypeScript sources, and it installs the dev dependencies on every deployment.

## 12. Decisions

| Question | Decision | Status |
|---|---|---|
| Storage abstraction | One container per user (`user-{alias}`) | active |
| Container creation | Service identity creates the container | active |
| Storage credential | Managed identity; the account key is the local-development fallback | active |
| Alias pepper | Dedicated Key Vault secret, independent of the account key | active |
| Identifiers | ULIDs, opaque, never rendered | active |
| User identity | `userAlias`; the oid never leaves the API | active |
| Authentication | Entra ID via MSAL, user tokens only | active |
| Backend hosting | Azure App Service | active |
| API language | Node.js + Express + TypeScript | active |
| Mobile | Expo + React Native Web, npm-workspaces monorepo | planned (P3, P4) |
| Metadata store | Blob `library.json` behind a `LibraryRepository` interface | planned (P2) |
| Offline support | Deferred to P6 | planned |
| CI/CD PR previews | Auto-deploy to a staging slot | planned (P5) |
| Production deploys | Manual approval gate | planned (P5) |
| Electron builds in CI | Deferred | planned |
| Account model | Invite-only: request in-app, the address is invited automatically (§14) | active |
| Tenant sign-up by email validation | **Bounded by the verified domains** — a mailbox at a verified domain may join uninvited; everyone else enters by invitation | active |
| Access approval store | Shared blob container `eurydice-access`, keyed by hashed email | active |
| Approval binding | By **email**, not alias — the requester has no Entra identity yet | active |
| Revocation | Delete the approval blob; the Entra account is left untouched | planned |
| Entra invitation | Automatic: the API sends a B2B invitation, Entra emails the redemption link | active |

## 13. Risks and open questions

- **App Service request cap** — the request body limit is `MAX_REQUEST_BODY_SIZE`, defaulting to 30mb to match the platform's ~30MB cap. A file over the cap cannot be added at all until uploads are chunked. The client learns the cap from `/api/me` and skips such a file before sending it.
- **Entra registrations** — `890f0c0b-…` (dev, `EurydiceAppTest`) and `8cbb8b45-…` (prod, `EurydiceAppProd`). The client build must target the right one per environment. **Each registration is both the MSAL client and the API resource** — `VITE_AZURE_CLIENT_ID` and `AZURE_CLIENT_ID` are the same GUID — so there is no second registration to grant consent against (§4, §14.10).
- **Audio streaming through the API (§7)** trades egress for keylessness; revisit if usage grows.
- **Offline** needs client-mintable IDs — ULIDs are chosen partly to keep that door open.
- **The access-request endpoint is unauthenticated** (§14.7) — it is a write vector on shared storage and needs its own rate limits, body cap, domain restriction and kill switch.
- **The shared access container holds email addresses** — the one place where the alias model (§5) does not protect a personal identifier.
- **Approval is bound to an email address** — a user who signs in with a different address than the one they requested with is rejected until an admin approves that address.

---

## 14. Account model

*The access gate is opt-in: it applies only while `ACCESS_REQUEST_ENABLED` is true, and is not applied at all while it is false. Revoking an approval is not implemented.*

### 14.1 What "create an account" means

Eurydice has no user database and never will: the Entra `oid` is the only identity (§5) and no password is ever handled by the app. A user "creates an account" by being **invited into the Entra tenant**, and the app provisions their library on their first authenticated request.

The tenant stays **closed to anyone outside its verified domains**. Entra can admit a person by email validation, but only when their address is at a **verified domain** — the knob is `allowEmailVerifiedUsersToJoinOrganization`, and the tenant's verified domains are `jmooretenorgmail.onmicrosoft.com` and `moontreegamestudios.com`. The app registrations remain *Accounts in this organizational directory only*, so Entra issues a token only to a member or a guest. Two consequences shape everything below:

1. A new person can sign in only if an administrator created their account, the access-request flow invited them, or they hold a mailbox at a verified domain. The app therefore cannot self-serve sign-up; it can only **request access**.
2. Because membership in the tenant is granted by invitation (or by holding a verified-domain mailbox), tenant membership is the primary gate. The application-level gate (§14.5) exists to make approval explicit, revocable and auditable.

The alternative designs were considered and rejected:

| Design | Rejected because |
|---|---|
| Tenant sign-up open to every email address | Lets anyone who reaches the sign-up page become a tenant member; the allowlist then becomes load-bearing rather than advisory. |
| Multi-tenant app + "Any Microsoft account" | Requires the API to validate tokens from an unbounded set of tenants (§4), widening the attack surface for no benefit at this scale. |
| Eurydice-local accounts (email + password) | Contradicts §4 and §5, and introduces password storage, reset and verification flows into a client that currently has none. |

### 14.2 Flow

| # | Actor | Action | Result |
|---|---|---|---|
| 1 | person | `POST /api/access-requests` | API checks the limits, writes `requests/{id}.json`, and invites the address |
| 2 | person | — | Graph sends the invitation; Entra emails the person a redemption link (§14.9) |
| 3 | API | — | writes `approvals/{hash}.json` for the address and for the guest's principal name |
| 4 | person | polls `GET /api/access-requests/:id` | status becomes `approved` |
| 5 | person | accepts the invitation | the guest becomes usable |
| 6 | person | signs in with Microsoft | Entra issues a user token for the tenant |
| 7 | person | `GET /api/library/tracks` (Bearer) | gate passes → container and library provisioned (§14.6) |

Nobody decides anything. The request is granted as it arrives, and the person who receives the invitation decides whether to take it. An administrator can still reject a request through the admin routes (§14.3), which is what the queue exists for.

### 14.3 API surface

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/api/access-requests` | none | Request access. Invites the address and returns `{ id, status }`. |
| GET | `/api/access-requests/:id` | none | Poll status: `pending` \| `approved` \| `rejected` \| `failed`. |
| GET | `/api/admin/access-requests` | admin | List pending requests. |
| POST | `/api/admin/access-requests/:id/approve` | admin | Approve — writes the approval blob. |
| POST | `/api/admin/access-requests/:id/reject` | admin | Reject — clears the request. |

"An admin" is a signed-in user whose address is listed in `ACCOUNT_ADMIN_EMAILS`. The admin authenticates exactly like any other user; there is no separate admin credential and no separate admin token.

The request id is a random UUID. `GET /api/access-requests/:id` returns only the status, never the address, so possession of the id is what authorises seeing it.

### 14.4 Access registry

One blob per item, so no read-modify-write race exists — the `library.json` race (§2.2) is deliberately not repeated here:

```
eurydice-access/
  requests/{uuid}.json      { id, email, note, requestedAt, status, error? }
  approvals/{sha256}.json   { email, approvedAt, approvedBy }
  state/daily.json          { date, count }
```

`eurydice-access` is a **shared** container, not a per-user one: the requester has no Entra account yet, so there is no alias to namespace by. It is created on demand by the managed identity, the same way `user-{alias}` containers are (`api/src/services/blobStorage.ts:78`).

Blob names are the hex SHA-256 of the normalised (trimmed, lowercased) address, so a container listing does not disclose who asked. The address itself lives in the blob body.

`state/daily.json` counts the accounts created today. It is the one bound that does not depend on the caller: a per-IP limit is free to bypass with more addresses, and a per-address limit is free to bypass with more addresses, but the day's total is the same whoever asks.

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

`GET /api/me` (`api/src/index.ts:65`) gains `provisioned` and `isAdmin` alongside the existing `alias`, `name` and `email`, and reports `maxUploadBytes` and `allowedExtensions` so the client knows what it may upload before it sends anything. The change is additive; the oid is still never returned. `provisioned` is `false` only on the request that created the account, which drives the first-scan welcome state (§14.8), and `isAdmin` reports whether the caller's address is in `ACCOUNT_ADMIN_EMAILS` so the client can show admin affordances only to administrators. `accountCreatedAt` is written into `library.json` settings by `ensureAccount` and is not part of the response.

### 14.7 Abuse controls

`POST /api/access-requests` is unauthenticated and writes to storage, so it gets its own limits rather than the global one (600 per 5 minutes, `api/src/index.ts:39`):

| Control | Value |
|---|---|
| Rate limit | 5 per hour and 20 per day per IP |
| Body size | 4 KB for this route only |
| Validation | `zod` — email format, note ≤ 500 characters, control characters stripped |
| Domain restriction | `ACCESS_REQUEST_ALLOWED_DOMAINS` (optional) |
| Open requests per address | `MAX_OPEN_REQUESTS_PER_ADDRESS`, default 1 |
| Accounts per day | `MAX_NEW_ACCOUNTS_PER_DAY`, default 50 |
| Kill switch | `ACCESS_REQUEST_ENABLED` |

The response is the same shape whether or not the address is already approved or already a tenant member, so the endpoint cannot be used to probe who has an account. The status endpoint tells the truth, but only to a holder of the unguessable id.

The per-IP limit is the weakest of these, because an attacker with many addresses gets a fresh allowance from each. The per-address limit and the daily total are what actually bound the damage, and the daily total is the only one that holds however the traffic is distributed.

**A request that cannot be invited is not an account.** The invitation is redeemed by the person in their own browser, so spam produces pending invitations rather than working accounts — an attacker needs a working mailbox per address, which is what makes the daily total affordable.

### 14.8 Client behaviour

- The login screen (`apps/desktop/src/App.jsx`) has a **"Request access"** link that opens a small form — address, optional note.
- After submitting, the client polls `GET /api/access-requests/:id` every 15 s for up to 20 minutes and switches to "You've been approved — sign in now" when the status changes. The id is kept in `localStorage` so the request survives an app restart.
- The API client carries the API's typed error code, so `403 AccountNotAllowed` renders the pending screen rather than a generic error toast.
- `/api/me` reporting `provisioned: false` drives a welcome state that prompts for the first scan.

No external browser is involved, so the Electron main process needs no change: there is no sign-up page to open in the system browser.

### 14.9 Entra invitation

**The invitation is automatic.** A request does not create an account in Eurydice; it creates a **guest invitation** in the tenant, and Entra emails the person a redemption link. A guest is *invited*, never self-registered: the tenant admits nobody from outside its verified domains on their own.

The API calls Graph `POST /v1.0/invitations` with the `User.Invite.All` app role. **The identity is the credential**: the App Service's managed identity holds that app role on Microsoft Graph, so there is no client secret, no certificate, and no credential in the app settings at all. A client secret would have been a directory-wide bearer string for the narrow job of sending one invitation, which is a poor trade.

Locally there is no managed identity, so the developer's own credential is used instead — it needs Graph permissions of its own.

Entra rewrites the local part of a guest's user principal name, so `a.b@example.com` becomes `a_b_example.com#EXT#@tenant.onmicrosoft.com`. The approval is therefore recorded against **both** the invited address and the principal name, because a token may carry either.

The redemption lands on `GET /invited`, which says what to do next: the app is a desktop application, so there is no web page to return to.

Graph is called from the request handler and nowhere else.

### 14.10 Entra configuration

| Setting | Value | Why |
|---|---|---|
| The app registration (per environment) | Supported account types = *Accounts in this organizational directory only* | keeps the tenant closed |
| The enterprise application | *User assignment required: No* | otherwise every invited guest needs a manual assignment first |
| The app registration | Delegated scope `access-as-user` on `api://{clientId}`, configured against its own resource | the client asks for `<audience>/.default`, which resolves to the permissions configured against that resource; without one there is nothing for the scope to resolve to (§4) |
| The app registration | **Tenant-wide admin consent** for that scope | an invited guest is consented nothing by default and would fail with `AADSTS65001` on first sign-in |
| The app registration | **No** Azure Storage delegated permission | it would grant standing delegated access to Storage for a code path that stays dead (§4) |
| The app registration | **No** client secret | the managed identity is the credential for Graph (§14.9) |
| The managed identity | **`User.Invite.All`** app role on Microsoft Graph | lets the API send guest invitations with no credential of its own (§14.9) |
| Tenant | Sign-up by email validation **bounded by the verified domains** | a mailbox at a verified domain may join uninvited; anyone else needs an invitation (§14.1) |
| Tenant | B2B invitations **enabled** | Graph answers 403 for an app-only token otherwise |

The application calls its own API, so the registration has to list its own scope against its own resource. The portal's *My APIs* picker will not list a registration itself — add it with a Graph `PATCH` on `requiredResourceAccess`, or grant the consent with a Graph `POST` on `oauth2PermissionGrants`.

### 14.11 Configuration keys

| Variable | Purpose |
|---|---|
| `ACCOUNT_ADMIN_EMAILS` | Addresses allowed to approve and reject requests |
| `ACCOUNT_ALLOWLIST` | Addresses pre-approved, bypassing the request flow |
| `ACCESS_REQUEST_ALLOWED_DOMAINS` | Optional domain restriction on requests |
| `ACCESS_REQUEST_ENABLED` | Kill switch for the request endpoint |

All four are app settings on the API and belong in `api/.env` locally. `validateConfig` (`api/src/config/index.ts:82`) reports an empty `ACCOUNT_ADMIN_EMAILS` while the request endpoint is enabled, since it would otherwise be unapprovable.

### 14.12 Tests

- **API** — request validation and rate limits; a request is written to `requests/{id}.json`; approve writes `approvals/{hash}.json`; a non-admin gets 403 on the admin routes; the gate passes for the static allowlist and for an approved address; the gate fails with 403 for an unknown address **and creates no container**; provisioning is idempotent; the oid appears in no response body, header or URL.
- **Client** — the request form submits and shows the pending state; the status flips to approved; a 403 renders the pending screen.
- **Regression** — `api/src/middleware/auth.test.ts` and `api/src/services/identity.test.ts` must pass unchanged.
