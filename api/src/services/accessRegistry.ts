import { createHash, randomUUID } from 'crypto'
import { listAccessBlobNames, readAccessBlob, writeAccessBlob } from './blobStorage.js'

export type AccessRequestStatus = 'pending' | 'approved' | 'rejected'

export interface AccessRequest {
  id: string
  email: string
  note?: string
  requestedAt: number
  status: AccessRequestStatus
}

export interface Approval {
  email: string
  approvedAt: number
  approvedBy: string
}

const REQUEST_PREFIX = 'requests/'
const APPROVAL_PREFIX = 'approvals/'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Normalises an address for comparison and for hashing.
 *
 * Every comparison in the account model goes through this, so `User@Example.com`
 * and `user@example.com ` cannot become two different accounts.
 */
export function normalizeAddress(address: string): string {
  return address.trim().toLowerCase()
}

/**
 * Whether a string is a well-formed request id.
 *
 * The id reaches us as a URL segment on an *unauthenticated* route, and it is
 * interpolated into a blob name. Only a UUID is accepted, so a crafted value
 * cannot address a blob outside the `requests/` prefix.
 */
export function isValidRequestId(id: string): boolean {
  return UUID_PATTERN.test(id)
}

/**
 * Blob name for an approval.
 *
 * The name is the hex SHA-256 of the normalised address, so listing the
 * container does not disclose who asked. The address itself lives in the blob
 * body (DESIGN.md §14.4).
 */
export function approvalBlobName(email: string): string {
  const digest = createHash('sha256').update(normalizeAddress(email), 'utf8').digest('hex')
  return `${APPROVAL_PREFIX}${digest}.json`
}

function requestBlobName(id: string): string {
  return `${REQUEST_PREFIX}${id}.json`
}

/**
 * Records a request. One blob per request, so there is no read-modify-write
 * race between concurrent submitters.
 */
export async function createAccessRequest(email: string, note?: string): Promise<AccessRequest> {
  const request: AccessRequest = {
    id: randomUUID(),
    email: normalizeAddress(email),
    requestedAt: Date.now(),
    status: 'pending',
  }

  if (note) {
    request.note = note
  }

  await writeAccessBlob(requestBlobName(request.id), JSON.stringify(request, null, 2))
  return request
}

export async function getAccessRequest(id: string): Promise<AccessRequest | null> {
  if (!isValidRequestId(id)) return null

  const content = await readAccessBlob(requestBlobName(id))
  if (!content) return null

  return JSON.parse(content) as AccessRequest
}

export async function listPendingRequests(): Promise<AccessRequest[]> {
  const names = await listAccessBlobNames(REQUEST_PREFIX)

  const loaded = await Promise.all(
    names.map(async (name) => {
      const content = await readAccessBlob(name)
      if (!content) return null
      try {
        return JSON.parse(content) as AccessRequest
      } catch {
        // A malformed blob must not hide every other pending request.
        return null
      }
    })
  )

  return loaded
    .filter((request): request is AccessRequest => request !== null)
    .filter((request) => request.status === 'pending')
    .sort((a, b) => a.requestedAt - b.requestedAt)
}

export async function isApproved(email: string): Promise<boolean> {
  const content = await readAccessBlob(approvalBlobName(email))
  return content !== null
}

/**
 * Writes the approval, then marks the request approved.
 *
 * The approval blob is written first: it is what the gate actually reads, so a
 * failure between the two writes leaves the user approved with a stale request
 * rather than approved-looking-but-locked-out.
 */
export async function approveRequest(id: string, approvedBy: string): Promise<Approval | null> {
  const request = await getAccessRequest(id)
  if (!request) return null

  const approval: Approval = {
    email: request.email,
    approvedAt: Date.now(),
    approvedBy: normalizeAddress(approvedBy),
  }

  await writeAccessBlob(approvalBlobName(request.email), JSON.stringify(approval, null, 2))
  await writeAccessBlob(
    requestBlobName(request.id),
    JSON.stringify({ ...request, status: 'approved' } satisfies AccessRequest, null, 2)
  )

  return approval
}

/**
 * Marks a request rejected.
 *
 * The blob is kept rather than deleted so the status endpoint can still tell
 * the requester the truth; it drops out of the pending list because that list
 * filters on status.
 */
export async function rejectRequest(id: string): Promise<boolean> {
  const request = await getAccessRequest(id)
  if (!request) return false

  await writeAccessBlob(
    requestBlobName(request.id),
    JSON.stringify({ ...request, status: 'rejected' } satisfies AccessRequest, null, 2)
  )

  return true
}
