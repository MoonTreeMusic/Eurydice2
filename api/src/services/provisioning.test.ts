import { describe, it, expect, vi, beforeEach } from 'vitest'

const { upload, exists, createIfNotExists, getBlockBlobClient, getContainerClient, BlobServiceClient } =
  vi.hoisted(() => {
    const upload = vi.fn()
    const exists = vi.fn()
    const createIfNotExists = vi.fn()
    const getBlockBlobClient = vi.fn(() => ({ upload, exists }))
    const getContainerClient = vi.fn(() => ({ createIfNotExists, getBlockBlobClient }))
    const BlobServiceClient = vi.fn(() => ({ getContainerClient }))
    return { upload, exists, createIfNotExists, getBlockBlobClient, getContainerClient, BlobServiceClient }
  })

vi.mock('@azure/storage-blob', () => ({
  BlobServiceClient,
  ContainerClient: class {},
  StorageSharedKeyCredential: class {},
  generateBlobSASQueryParameters: vi.fn(),
  BlobSASPermissions: { parse: vi.fn() },
}))

vi.mock('@azure/identity', () => ({
  ManagedIdentityCredential: class {},
  OnBehalfOfCredential: class {},
}))

import { config } from '../config/index.js'
import { ensureAccount } from './blobStorage.js'

beforeEach(() => {
  upload.mockReset()
  exists.mockReset()
  createIfNotExists.mockReset()
  getBlockBlobClient.mockClear()
  getContainerClient.mockClear()
  upload.mockResolvedValue(undefined)
  exists.mockResolvedValue(false)
  createIfNotExists.mockResolvedValue(undefined)
  config.azure.managedIdentityClientId = 'mi-client-id'
})

describe('ensureAccount', () => {
  it('creates the container and writes an initial library on first sign-in', async () => {
    const result = await ensureAccount('freshalias01', 'token')

    expect(result).toEqual({ created: true })
    expect(createIfNotExists).toHaveBeenCalledTimes(1)
    expect(getBlockBlobClient).toHaveBeenCalledWith('library.json')
    expect(upload).toHaveBeenCalledTimes(1)

    const [content] = upload.mock.calls[0]

    const library = JSON.parse(content as string)
    expect(library).toEqual(expect.objectContaining({ tracks: [], playlists: [] }))
    expect(library).not.toHaveProperty('nextId')
    expect(library.settings.schemaVersion).toBe(1)
    expect(typeof library.settings.accountCreatedAt).toBe('number')
  })

  it('leaves an existing library untouched', async () => {
    exists.mockResolvedValue(true)

    const result = await ensureAccount('existingalias', 'token')

    expect(result).toEqual({ created: false })
    expect(upload).not.toHaveBeenCalled()
  })

  it('is idempotent: a second call after creation does not overwrite', async () => {
    exists.mockResolvedValue(false)
    const first = await ensureAccount('idempotentalias', 'token')

    exists.mockResolvedValue(true)
    const second = await ensureAccount('idempotentalias', 'token')

    expect(first.created).toBe(true)
    expect(second.created).toBe(false)
    expect(upload).toHaveBeenCalledTimes(1)
  })
})
