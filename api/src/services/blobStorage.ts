import {
  BlobServiceClient,
  ContainerClient,
  generateBlobSASQueryParameters,
  BlobSASPermissions,
  StorageSharedKeyCredential,
} from '@azure/storage-blob'
import type { TokenCredential } from '@azure/core-auth'
import { OnBehalfOfCredential, ManagedIdentityCredential } from '@azure/identity'
import { config } from '../config/index.js'
import type { Library } from '../types.js'

function getBlobServiceUrl(): string {
  return `https://${config.azure.storageAccountName}.blob.core.windows.net`
}

/**
 * Credential that needs no user assertion.
 *
 * The managed identity is preferred when configured: it is scoped by Azure RBAC
 * rather than being a full-account credential. The storage account key is the
 * local-development fallback. This is the only credential available to the
 * unauthenticated access-request endpoints, which have no user token to assert.
 */
function getAppCredential(): TokenCredential | StorageSharedKeyCredential | undefined {
  if (config.azure.managedIdentityClientId) {
    return new ManagedIdentityCredential(config.azure.managedIdentityClientId)
  }

  if (config.azure.storageAccountKey) {
    return new StorageSharedKeyCredential(config.azure.storageAccountName, config.azure.storageAccountKey)
  }

  return undefined
}

/**
 * Credential used for blob data operations (read/write metadata).
 *
 * The managed identity is preferred when configured: it is scoped by Azure RBAC
 * rather than being a full-account credential. The storage account key is the
 * local-development fallback and is only *required* for SAS signing.
 */
async function getDataCredential(userAccessToken: string): Promise<TokenCredential | StorageSharedKeyCredential> {
  const appCredential = getAppCredential()
  if (appCredential) {
    return appCredential
  }

  if (config.auth.clientSecret) {
    return new OnBehalfOfCredential({
      tenantId: config.auth.tenantId,
      clientId: config.auth.clientId,
      clientSecret: config.auth.clientSecret,
      userAssertionToken: userAccessToken,
    })
  }

  throw new Error(
    'No Azure Storage credentials configured. Set AZURE_MI_CLIENT_ID for the managed identity, ' +
      'or AZURE_STORAGE_ACCOUNT_KEY for local dev.'
  )
}

async function getBlobServiceClient(userAccessToken: string): Promise<BlobServiceClient> {
  const credential = await getDataCredential(userAccessToken)
  return new BlobServiceClient(getBlobServiceUrl(), credential)
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function streamToString(stream: any): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: string[] = []
    stream.on('data', (chunk: string | Buffer) => {
      chunks.push(typeof chunk === 'string' ? chunk : chunk.toString())
    })
    stream.on('end', () => resolve(chunks.join('')))
    stream.on('error', reject)
  })
}

/**
 * Container name for a user alias.
 *
 * The alias is already restricted to lowercase base32 characters, so no
 * escaping is needed; the sanitiser only guards against a malformed alias.
 */
export function getContainerName(alias: string): string {
  return `user-${alias.replace(/[^a-z0-9]/g, '-').toLowerCase()}`
}

const containerCache = new Map<string, Promise<ContainerClient>>()

export async function ensureUserContainer(alias: string, userAccessToken: string): Promise<ContainerClient> {
  const cached = containerCache.get(alias)
  if (cached) return cached

  const pending = (async () => {
    const blobServiceClient = await getBlobServiceClient(userAccessToken)
    const containerClient = blobServiceClient.getContainerClient(getContainerName(alias))
    await containerClient.createIfNotExists()
    return containerClient
  })()

  containerCache.set(alias, pending)

  try {
    return await pending
  } catch (error) {
    containerCache.delete(alias)
    throw error
  }
}

/**
 * Name of the shared container holding access requests and approvals.
 *
 * It is deliberately *not* per-user: the requester has no Entra account yet, so
 * there is no alias to namespace by (DESIGN.md §14.4).
 */
export const ACCESS_CONTAINER_NAME = 'eurydice-access'

let accessContainerCache: Promise<ContainerClient> | undefined

export async function ensureAccessContainer(): Promise<ContainerClient> {
  if (!accessContainerCache) {
    const pending = (async () => {
      const credential = getAppCredential()
      if (!credential) {
        throw new Error(
          'The access registry needs an app credential. Set AZURE_MI_CLIENT_ID for the managed ' +
            'identity, or AZURE_STORAGE_ACCOUNT_KEY for local dev. On-behalf-of is not available ' +
            'here: an access request is unauthenticated, so there is no user token to assert.'
        )
      }
      const blobServiceClient = new BlobServiceClient(getBlobServiceUrl(), credential)
      const containerClient = blobServiceClient.getContainerClient(ACCESS_CONTAINER_NAME)
      await containerClient.createIfNotExists()
      return containerClient
    })()

    accessContainerCache = pending

    try {
      return await pending
    } catch (error) {
      accessContainerCache = undefined
      throw error
    }
  }

  return accessContainerCache
}

export async function readAccessBlob(blobName: string): Promise<string | null> {
  const containerClient = await ensureAccessContainer()
  const blobClient = containerClient.getBlockBlobClient(blobName)

  try {
    const downloadResponse = await blobClient.download()
    return await streamToString(downloadResponse.readableStreamBody!)
  } catch (error: unknown) {
    const restError = error as { code?: string }
    if (restError.code === 'BlobNotFound') {
      return null
    }
    throw error
  }
}

export async function writeAccessBlob(blobName: string, content: string): Promise<void> {
  const containerClient = await ensureAccessContainer()
  const blobClient = containerClient.getBlockBlobClient(blobName)
  await blobClient.upload(content, Buffer.byteLength(content))
}

export async function listAccessBlobNames(prefix: string): Promise<string[]> {
  const containerClient = await ensureAccessContainer()
  const names: string[] = []
  for await (const blob of containerClient.listBlobsFlat({ prefix })) {
    names.push(blob.name)
  }
  return names
}

export async function getLibrary(alias: string, userAccessToken: string): Promise<Library> {
  const containerClient = await ensureUserContainer(alias, userAccessToken)
  const blobClient = containerClient.getBlockBlobClient('library.json')

  try {
    const downloadResponse = await blobClient.download()
    const content = await streamToString(downloadResponse.readableStreamBody!)
    return JSON.parse(content) as Library
  } catch (error: unknown) {
    const restError = error as { code?: string }
    if (restError.code === 'BlobNotFound') {
      return {
        tracks: [],
        playlists: [],
        settings: {},
      }
    }
    throw error
  }
}

export async function saveLibrary(alias: string, library: Library, userAccessToken: string): Promise<void> {
  const containerClient = await ensureUserContainer(alias, userAccessToken)
  const blobClient = containerClient.getBlockBlobClient('library.json')
  const content = JSON.stringify(library, null, 2)
  await blobClient.upload(content, Buffer.byteLength(content))
}

/**
 * First-login provisioning (DESIGN.md §14.6).
 *
 * Idempotent: an account whose library already exists is left completely
 * untouched, so a repeated call cannot reset a user's library. Returns whether
 * this call was the one that created the account, which `/api/me` reports as
 * `provisioned: false` to drive the first-scan welcome state.
 */
export async function ensureAccount(
  alias: string,
  userAccessToken: string
): Promise<{ created: boolean }> {
  const containerClient = await ensureUserContainer(alias, userAccessToken)
  const blobClient = containerClient.getBlockBlobClient('library.json')

  if (await blobClient.exists()) {
    return { created: false }
  }

  const library: Library = {
    tracks: [],
    playlists: [],
    settings: { accountCreatedAt: Date.now(), schemaVersion: 1 },
  }

  const content = JSON.stringify(library, null, 2)
  await blobClient.upload(content, Buffer.byteLength(content))

  return { created: true }
}

/**
 * Stores a track's audio.
 *
 * The blob path is server-controlled: the track id and a fixed name, never the
 * filename the client sent. The original filename is metadata on the track
 * instead, so a hostile name cannot reach a blob path at all.
 */
export async function uploadTrackFile(
  alias: string,
  trackId: string,
  mimeType: string,
  data: Buffer,
  userAccessToken: string
): Promise<string> {
  const containerClient = await ensureUserContainer(alias, userAccessToken)
  const blobPath = `tracks/${trackId}/audio`
  const blobClient = containerClient.getBlockBlobClient(blobPath)

  // The content type is set on the blob, so the browser knows what it is
  // playing without having to guess from the bytes.
  await blobClient.upload(data, data.length, {
    blobHTTPHeaders: { blobContentType: mimeType },
  })

  return blobPath
}

export async function deleteTrackFile(
  alias: string,
  path: string,
  userAccessToken: string
): Promise<void> {
  const blobServiceClient = await getBlobServiceClient(userAccessToken)
  const containerClient = blobServiceClient.getContainerClient(getContainerName(alias))
  const blobClient = containerClient.getBlockBlobClient(path)
  await blobClient.deleteIfExists()
}

/**
 * Issues a short-lived read URL for a track.
 *
 * The account key is only used to *sign* the SAS — it never performs a data
 * operation. DESIGN.md §7 tracks the replacement with self-signed API URLs
 * that need no long-lived storage credential at all.
 */
export async function getSignedTrackUrl(
  alias: string,
  path: string,
  userAccessToken: string,
  expiresInSeconds: number = 3600
): Promise<{ url: string; expiresAt: number }> {
  if (!config.azure.storageAccountKey) {
    throw new Error(
      'Signing playback URLs requires AZURE_STORAGE_ACCOUNT_KEY. ' +
        'See DESIGN.md §7 for the planned keyless replacement.'
    )
  }

  const credential = new StorageSharedKeyCredential(
    config.azure.storageAccountName,
    config.azure.storageAccountKey
  )
  const blobServiceClient = new BlobServiceClient(getBlobServiceUrl(), credential)
  const containerClient = blobServiceClient.getContainerClient(getContainerName(alias))
  const blobClient = containerClient.getBlockBlobClient(path)

  const expiresAt = new Date(Date.now() + expiresInSeconds * 1000)

  const sasQueryParams = generateBlobSASQueryParameters(
    {
      containerName: containerClient.containerName,
      blobName: blobClient.name,
      permissions: BlobSASPermissions.parse('r'),
      expiresOn: expiresAt,
    },
    credential
  )

  return {
    url: `${blobClient.url}?${sasQueryParams.toString()}`,
    expiresAt: expiresAt.getTime(),
  }
}
