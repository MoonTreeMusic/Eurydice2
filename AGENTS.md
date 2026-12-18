# Eurydice Development Notes

## Documentation policy
`DESIGN.md` describes **the design as it should be**, not a history of how it got there.
- Document the current state. Do not record what was removed, replaced, superseded or deleted.
- No changelogs, no "previously…", no "~~struck-through~~" alternatives, no notes about deleted files.
- If an item is done, **delete it** rather than marking it complete. Finished work belongs in the commit log, not the design doc.
- Keep open issues and known gaps — those are current state.
- Do not restate historical facts that the code already expresses (which files exist, how a feature was named before).

## Azure changes
The tenant, the subscriptions and the storage accounts are **the user's**, not yours.
- **Ask before you write to Azure.** App settings, role assignments, app registrations, consent grants, storage containers, deployments — every one of them needs the user's explicit go-ahead first.
- This applies even when the change is obviously required, was implied by an earlier instruction, or mirrors something you already did elsewhere.
- **Read-only inspection is fine and encouraged** — `az webapp show`, `az role assignment list`, `az storage container list`, Graph `GET`s. That is how problems get diagnosed.
- Anything that writes — `az ... set|update|create|delete`, Graph `PATCH`/`POST`/`DELETE` — needs a yes first.
- Before asking, say what you would change, which resources it touches, and why. Then wait for the answer.
- If a write is approved for one resource, that is not approval for the next one.

## Project Structure
- **Electron + React** desktop music player
- **npm workspace**: `packages/*` and `apps/*` are the workspaces, `api/` keeps its own package
- **Frontend**: `apps/desktop/src/` (Vite + React)
- **Electron main**: `apps/desktop/main/main.js` (window only — the renderer talks to the API over HTTP)
- **API server**: `api/` (Express + TypeScript)
- **Shared code**: `packages/core` (API client, types, domain logic), `packages/ui` (components), `packages/theme` (design tokens)
- **Architecture**: see `DESIGN.md` (canonical)

## Running the App
```powershell
# Both at once (Electron app + API server)
npm run dev:all
```

Or in two terminals:
```powershell
# Terminal 1: API server (required for scan functionality)
cd api; npm run dev

# Terminal 2: Electron app
npm run dev
```

## Key Build Commands
```powershell
npm run dev:all    # Electron app (Vite) + API server (tsx watch) together
npm run dev        # Electron app (Vite) only
cd api; npm run build  # API server (TypeScript)
npm run build      # Full Electron build
cd api; npm run lint   # ESLint
cd api; npm run test   # Vitest
```

## Environment Files
- **Root `.env`**: Frontend config (`VITE_AZURE_*`, `VITE_API_BASE_URL`, `VITE_AZURE_REDIRECT_URI`)
- **`api/.env`**: Backend config (`AZURE_*`, `FFPROBE_PATH`, `CORS_ORIGINS`, `MAX_REQUEST_BODY_SIZE`, `MAX_NEW_ACCOUNTS_PER_DAY`)
- Both must exist and be properly configured. Both are gitignored — only `.env.example` files are tracked.

### Backend environment variables
| Variable | Purpose |
|---|---|
| `AZURE_ALIAS_PEPPER` | HMAC key for mapping an Entra oid to an opaque alias. **Must be identical across environments serving the same users, and must not be derived from the storage account key.** |
| `AZURE_MI_CLIENT_ID` | Client id of the user-assigned managed identity. Enables blob data operations via Entra RBAC, and it is the identity the API invites people as — it needs the `User.Invite.All` app role on Microsoft Graph. |
| `AZURE_STORAGE_ACCOUNT_KEY` | **Local development only** — the fallback when there is no managed identity. Neither deployed app needs it (DESIGN.md §7). |
| `AZURE_API_AUDIENCE` | Must be `api://<client-id>`; this is the token's audience. The client derives its scope from it as `<audience>/.default`. |
| `AZURE_API_ISSUER` | `https://login.microsoftonline.com/{tenant}/v2.0`. The literal placeholder `your_tenant` silently rejects every token. |
| `INVITE_REDIRECT_URL` | Where a redeemed invitation lands. Defaults to the API's own `GET /invited`. |
| `MAX_NEW_ACCOUNTS_PER_DAY` | How many accounts may be created in a day. Default 50. This is the bound that holds however the traffic is distributed. |
| `MAX_OPEN_REQUESTS_PER_ADDRESS` | How many open requests one address may have. Default 1. |
| `CORS_ORIGINS` | Comma-separated browser origins. Defaults to the local dev origins. **Neither deployed app sets it**, so a packaged Electron app (which loads over `file://` and sends `Origin: null`) is blocked — see DESIGN.md §2.2. |
| `MAX_REQUEST_BODY_SIZE` | Defaults to `30mb` (the App Service cap). It is also the per-file upload limit. Raise it locally while testing large files. |

## Authentication
- **User sign-in only** — MSAL in the renderer (system browser popup).
- The client requests the scope **`api://<client-id>/.default`**, derived from `VITE_AZURE_API_AUDIENCE` by the API client. The audience itself (`api://<client-id>`) is **not** a valid scope: Entra reads the resource as `api:/` and answers `AADSTS500011`. The registration must expose a delegated scope (`access-as-user`) against its own resource, with tenant-wide admin consent.
- The API **rejects application tokens** (`appid` present or `idtyp === 'app'`) — they would share one storage namespace.
- The API accepts both the v2.0 and v1.0 (`sts.windows.net/{tenant}/`) issuers.
- `GET /api/me` returns `{ alias, name, email }`.

## Identifier policy
- The Entra `oid` **never leaves the API process**. Containers are named `user-{alias}`, where `alias = base32(HMAC-SHA256(pepper, oid)).slice(0,12)`.
- Track and playlist ids are ULIDs (`t_…`, `p_…`) — opaque, sortable, never rendered in the UI.
- Regression test: `api/src/middleware/auth.test.ts` and `api/src/services/identity.test.ts`.

## Azure Storage
- One container per user: `user-{alias}` (created on demand by the managed identity).
  - Blob data operations use the **managed identity** when `AZURE_MI_CLIENT_ID` is set, otherwise the storage account key.
  - The storage account key is the **local-development fallback** only. Playback URLs are signed by the API itself and the audio is streamed through it, so no credential is needed to play a track — see `DESIGN.md` §7.
  - Storage account must have public access disabled.

## ffprobe for Music Metadata
```powershell
# Install ffmpeg (includes ffprobe)
winget install ffmpeg

# Find ffprobe location
where ffprobe 2>$null
# Or search WinGet packages folder:
Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Directory | Where-Object { $_.Name -like "*ffmpeg*" }

# Set in api/.env (use full path):
FFPROBE_PATH=C:\path\to\ffprobe.exe
```

## Common Errors
| Error | Solution |
|-------|----------|
| `jwt issuer invalid` | Token uses v1.0 issuer - auth middleware accepts both |
| `jwt audience invalid` | Client requested the wrong scope - use `api://<client-id>/.default` |
| `Application tokens are not accepted` | The client signed in with device code instead of a user - use MSAL user login |
| `AZURE_ALIAS_PEPPER is not configured` | Set the pepper (Key Vault secret `EurydiceAliasPepper`) in `api/.env` |
| `Public access not permitted` | Remove `access: 'container'` when creating containers |
| `BlobNotFound` | Check `error.code === 'BlobNotFound'`, not message |
| `Cannot find ffprobe` | Set `FFPROBE_PATH` in `api/.env` |
| A track has no artist or album | ffprobe is missing on the server, or the file carries no tags - `services/library.ts` falls back to the filename as the title |
| API config empty | API server needs `import 'dotenv/config'` at top of index.ts |

## Production Deployment (Azure App Service)

### Deployment artifact
The web app runs `npm start` straight from the deployed folder, and App Service does **not** run a build for a zip deployment. The artifact must therefore carry its own dependencies:
```
package.json + package-lock.json + dist/ + node_modules/   (production dependencies only)
```
Build it with `npm ci --omit=dev --prefix <staging>` and zip it with forward slashes. Leave `SCM_DO_BUILD_DURING_DEPLOYMENT` unset — the Oryx build runs `npm run build`, which fails without the TypeScript sources, and it reinstalls the dev dependencies on every deploy.

### Secrets
App Service does not resolve Key Vault references on these apps — the reference string reaches the container unchanged. The API resolves them itself at startup with its managed identity (`api/src/services/secrets.ts`), so the app setting keeps the reference form:
```
AZURE_ALIAS_PEPPER=@Microsoft.KeyVault(SecretUri=https://<vault>.vault.azure.net/secrets/EurydiceAliasPepper)
```
An unresolved reference stops the app with an explicit reason instead of starting with the wrong value.

The storage account key is a **local-development fallback** only. A deployed app reaches storage with its managed identity and signs playback URLs with the alias pepper, so it needs no storage credential at all — see `DESIGN.md` §7.

### Key Vault
The alias pepper lives in Key Vault and is referenced from App Service app settings:
```powershell
# Grant the App Service's user-assigned identity read access (data plane)
az role assignment create --role "Key Vault Secrets User" --assignee <mi-object-id> `
  --scope /subscriptions/<sub>/resourceGroups/<rg>/providers/Microsoft.KeyVault/vaults/<vault>

# Point App Service at the identity and the secret
az webapp config appsettings set -g <rg> -n <app> --settings `
  KEYVAULTREFERENCEIDENTITY=<mi-client-id> `
  AZURE_ALIAS_PEPPER="@Microsoft.KeyVault(SecretUri=https://<vault>.vault.azure.net/secrets/EurydiceAliasPepper)" `
  AZURE_MI_CLIENT_ID=<mi-client-id>
```

### Storage RBAC
The app's managed identity needs **Storage Blob Data Owner** (Data Contributor cannot create containers):
```powershell
az role assignment create --role "Storage Blob Data Owner" --assignee <mi-object-id> `
  --scope /subscriptions/<sub>/resourceGroups/<rg>/providers/Microsoft.Storage/storageAccounts/<account>
```

### Graph RBAC
The same managed identity invites people into the tenant, so it needs the **`User.Invite.All`** app role on Microsoft Graph. There is **no client secret** for this — the identity is the credential.

```powershell
# The Graph service principal and the app role id for User.Invite.All
$graphSp = az graph sp list --filter "appId eq '00000003-0000-0000-c000-000000000000'" --query "[0].id" -o tsv
$role = az graph sp list --filter "appId eq '00000003-0000-0000-c000-000000000000'" `
  --query "[0].appRoles[?value=='User.Invite.All'].id" -o tsv

# The managed identity, as a service principal
$mi = az graph sp list --filter "appId eq '<mi-client-id>'" --query "[0].id" -o tsv

az graph rest --method POST --url "https://graph.microsoft.com/v1.0/servicePrincipals/$mi/appRoleAssignments" `
  --body "{\"principalId\":\"$mi\",\"resourceId\":\"$graphSp\",\"appRoleId\":\"$role\"}"
```

The tenant also needs **B2B invitations enabled**, or Graph refuses an app-only token.

### Deploy API
```powershell
cd api
az webapp up --name eurydice-api --resource-group your-rg --zip-deploy
```
