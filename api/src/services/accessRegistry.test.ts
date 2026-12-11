import { describe, it, expect, vi, beforeEach } from 'vitest'

const { readAccessBlob, writeAccessBlob, listAccessBlobNames } = vi.hoisted(() => ({
  readAccessBlob: vi.fn(),
  writeAccessBlob: vi.fn(),
  listAccessBlobNames: vi.fn(),
}))

vi.mock('./blobStorage.js', () => ({ readAccessBlob, writeAccessBlob, listAccessBlobNames }))

import {
  approvalBlobName,
  approveRequest,
  createAccessRequest,
  getAccessRequest,
  isApproved,
  isValidRequestId,
  listPendingRequests,
  normalizeAddress,
  rejectRequest,
} from './accessRegistry.js'

function storedJson(blobName: string): unknown {
  const call = writeAccessBlob.mock.calls.find(([name]) => name === blobName)
  expect(call, `expected a write to ${blobName}`).toBeTruthy()
  return JSON.parse(call![1] as string)
}

beforeEach(() => {
  readAccessBlob.mockReset()
  writeAccessBlob.mockReset()
  listAccessBlobNames.mockReset()
  readAccessBlob.mockResolvedValue(null)
  writeAccessBlob.mockResolvedValue(undefined)
  listAccessBlobNames.mockResolvedValue([])
})

describe('normalizeAddress', () => {
  it('lowercases and trims so one person cannot become two accounts', () => {
    expect(normalizeAddress('  User@Example.COM ')).toBe('user@example.com')
  })
})

describe('approvalBlobName', () => {
  it('hashes the address so a container listing does not disclose who asked', () => {
    const name = approvalBlobName('user@example.com')
    expect(name).toMatch(/^approvals\/[0-9a-f]{64}\.json$/)
    expect(name).not.toContain('user')
    expect(name).not.toContain('example')
  })

  it('hashes equivalent addresses to the same blob', () => {
    expect(approvalBlobName('User@Example.com')).toBe(approvalBlobName(' user@example.com '))
  })
})

describe('isValidRequestId', () => {
  it('accepts a uuid', () => {
    expect(isValidRequestId('11111111-1111-4111-8111-111111111111')).toBe(true)
  })

  it('rejects anything that could address a blob outside the requests prefix', () => {
    expect(isValidRequestId('../../approvals/x')).toBe(false)
    expect(isValidRequestId('requests/../approvals/x')).toBe(false)
    expect(isValidRequestId('')).toBe(false)
    expect(isValidRequestId('not-a-uuid')).toBe(false)
  })
})

describe('createAccessRequest', () => {
  it('writes one blob per request under the requests prefix', async () => {
    const request = await createAccessRequest('User@Example.com', 'hello')

    expect(request.email).toBe('user@example.com')
    expect(request.status).toBe('pending')
    expect(isValidRequestId(request.id)).toBe(true)

    const [blobName, content] = writeAccessBlob.mock.calls[0]
    expect(blobName).toBe(`requests/${request.id}.json`)
    expect(JSON.parse(content as string).email).toBe('user@example.com')
  })

  it('omits the note entirely when none was given', async () => {
    const request = await createAccessRequest('user@example.com')
    expect(request).not.toHaveProperty('note')
  })
})

describe('getAccessRequest', () => {
  it('refuses to read a blob for an id that is not a uuid', async () => {
    expect(await getAccessRequest('../../approvals/x')).toBeNull()
    expect(readAccessBlob).not.toHaveBeenCalled()
  })

  it('returns null when the blob is absent', async () => {
    readAccessBlob.mockResolvedValue(null)
    expect(await getAccessRequest('11111111-1111-4111-8111-111111111111')).toBeNull()
  })
})

describe('listPendingRequests', () => {
  it('returns only pending requests, oldest first', async () => {
    listAccessBlobNames.mockResolvedValue(['requests/a.json', 'requests/b.json', 'requests/c.json'])
    readAccessBlob.mockImplementation(async (name: string) => {
      if (name === 'requests/a.json') {
        return JSON.stringify({ id: 'a', email: 'a@x.com', requestedAt: 300, status: 'pending' })
      }
      if (name === 'requests/b.json') {
        return JSON.stringify({ id: 'b', email: 'b@x.com', requestedAt: 100, status: 'approved' })
      }
      return JSON.stringify({ id: 'c', email: 'c@x.com', requestedAt: 200, status: 'pending' })
    })

    const pending = await listPendingRequests()
    expect(pending.map((r) => r.id)).toEqual(['c', 'a'])
  })

  it('skips a malformed blob instead of hiding every other request', async () => {
    listAccessBlobNames.mockResolvedValue(['requests/good.json', 'requests/bad.json'])
    readAccessBlob.mockImplementation(async (name: string) => {
      if (name === 'requests/bad.json') return '{ not json'
      return JSON.stringify({ id: 'good', email: 'g@x.com', requestedAt: 1, status: 'pending' })
    })

    const pending = await listPendingRequests()
    expect(pending.map((r) => r.id)).toEqual(['good'])
  })
})

describe('isApproved', () => {
  it('is true only when the approval blob exists', async () => {
    readAccessBlob.mockResolvedValueOnce(null)
    expect(await isApproved('user@example.com')).toBe(false)

    readAccessBlob.mockResolvedValueOnce('{"email":"user@example.com"}')
    expect(await isApproved('user@example.com')).toBe(true)
  })
})

describe('approveRequest', () => {
  it('writes the approval blob and marks the request approved', async () => {
    const request = { id: '11111111-1111-4111-8111-111111111111', email: 'user@example.com', requestedAt: 1, status: 'pending' as const }
    readAccessBlob.mockResolvedValue(JSON.stringify(request))

    const approval = await approveRequest(request.id, 'Admin@Example.com')

    expect(approval).toEqual(
      expect.objectContaining({ email: 'user@example.com', approvedBy: 'admin@example.com' })
    )
    expect(storedJson(approvalBlobName('user@example.com'))).toEqual(approval)
    expect(storedJson(`requests/${request.id}.json`)).toEqual(
      expect.objectContaining({ status: 'approved' })
    )
  })

  it('writes the approval before the request update', async () => {
    const request = { id: '11111111-1111-4111-8111-111111111111', email: 'user@example.com', requestedAt: 1, status: 'pending' as const }
    readAccessBlob.mockResolvedValue(JSON.stringify(request))

    await approveRequest(request.id, 'admin@example.com')

    expect(writeAccessBlob.mock.calls[0][0]).toBe(approvalBlobName('user@example.com'))
  })

  it('returns null for an unknown request and writes nothing', async () => {
    readAccessBlob.mockResolvedValue(null)
    expect(await approveRequest('11111111-1111-4111-8111-111111111111', 'admin@example.com')).toBeNull()
    expect(writeAccessBlob).not.toHaveBeenCalled()
  })
})

describe('rejectRequest', () => {
  it('keeps the blob so the status endpoint can still tell the requester', async () => {
    const request = { id: '11111111-1111-4111-8111-111111111111', email: 'user@example.com', requestedAt: 1, status: 'pending' as const }
    readAccessBlob.mockResolvedValue(JSON.stringify(request))

    expect(await rejectRequest(request.id)).toBe(true)
    expect(storedJson(`requests/${request.id}.json`)).toEqual(
      expect.objectContaining({ status: 'rejected' })
    )
  })

  it('returns false for an unknown request', async () => {
    readAccessBlob.mockResolvedValue(null)
    expect(await rejectRequest('11111111-1111-4111-8111-111111111111')).toBe(false)
  })
})
