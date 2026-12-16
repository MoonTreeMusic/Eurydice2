import { createHash, randomUUID } from 'crypto'
import { listAccessBlobNames, readAccessBlob, writeAccessBlob } from './blobStorage.js'

export type AccessRequestStatus = 'pending' | 'approved' | 'rejected' | 'failed'

export interface AccessRequest {
  id: string
  email: string
  note?: string
  requestedAt: number
  status: AccessRequestStatus
  error?: string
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
 * Marks a request approved without deciding who approved it.
 *
 * Used when the grant is automatic: the approval blob is written separately,
 * under every address the caller might present.
 */
export async function markRequestApproved(id: string): Promise<void> {
  const request = await getAccessRequest(id)
  if (!request) return

  await writeAccessBlob(
    requestBlobName(request.id),
    JSON.stringify({ ...request, status: 'approved' } satisfies AccessRequest, null, 2)
  )
}

/**
 * Marks a request as failed, with the reason.
 *
 * A failed request does not count against the address, so the person can try
 * again once whatever was broken is fixed.
 */
export async function markRequestFailed(id: string, error: string): Promise<void> {
  const request = await getAccessRequest(id)
  if (!request) return

  await writeAccessBlob(
    requestBlobName(request.id),
    JSON.stringify({ ...request, status: 'failed', error } satisfies AccessRequest, null, 2)
  )
}

/**
 * Records an approval for an address directly.
 *
 * Used when the grant is automatic rather than an administrator's decision.
 * Several addresses can be approved at once, because a token may carry either
 * the invited address or the guest's user principal name.
 */
export async function recordApproval(email: string, approvedBy: string): Promise<Approval> {
  const approval: Approval = {
    email: normalizeAddress(email),
    approvedAt: Date.now(),
    approvedBy: normalizeAddress(approvedBy),
  }

  await writeAccessBlob(approvalBlobName(approval.email), JSON.stringify(approval, null, 2))
  return approval
}

/**
 * The request an address has already made, if any.
 *
 * The limit on open requests per address is what stops a spam run from filling
 * the registry with one request per address.
 */
export async function findRequestByEmail(email: string): Promise<AccessRequest | null> {
  const normalized = normalizeAddress(email)
  const names = await listAccessBlobNames(REQUEST_PREFIX)

  const loaded = await Promise.all(
    names.map(async (name) => {
      const content = await readAccessBlob(name)
      if (!content) return null
      try {
        return JSON.parse(content) as AccessRequest
      } catch {
        return null
      }
    })
  )

  const match = loaded.find(
    (request): request is AccessRequest => request !== null && request.email === normalized
  )

  return match ?? null
}

/**
 * How many requests this address has open.
 *
 * An open request is one waiting on an invitation. A failed one does not count,
 * so a person whose invitation did not arrive can try again.
 */
export async function countOpenRequestsByEmail(email: string): Promise<number> {
  const normalized = normalizeAddress(email)
  const names = await listAccessBlobNames(REQUEST_PREFIX)

  const loaded = await Promise.all(
    names.map(async (name) => {
      const content = await readAccessBlob(name)
      if (!content) return null
      try {
        return JSON.parse(content) as AccessRequest
      } catch {
        return null
      }
    })
  )

  return loaded.filter(
    (request): request is AccessRequest =>
      request !== null && request.email === normalized && request.status === 'pending'
  ).length
}

interface DailyCounter {
  date: string
  count: number
}

const DAILY_COUNTER_BLOB = 'state/daily.json'

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

/**
 * How many accounts were created today.
 *
 * This is the hard bound on a signup flood: it is counted across the whole
 * deployment rather than per address or per IP, both of which an attacker with
 * many addresses or many addresses' worth of proxies gets for free.
 */
export async function accountsCreatedToday(): Promise<number> {
  const content = await readAccessBlob(DAILY_COUNTER_BLOB)
  if (!content) return 0

  try {
    const counter = JSON.parse(content) as DailyCounter
    if (counter.date !== today()) return 0
    return counter.count
  } catch {
    return 0
  }
}

/**
 * Counts one more account against today's total.
 *
 * The counter is a blob, so two simultaneous requests can both read the same
 * count and both write it. That lets the real total overshoot the limit by
 * one or two, which is the right trade for a bound that exists to cap damage
 * rather than to count exactly.
 */
export async function recordAccountCreated(): Promise<number> {
  const current = await accountsCreatedToday()
  const next = current + 1

  const counter: DailyCounter = { date: today(), count: next }
  await writeAccessBlob(DAILY_COUNTER_BLOB, JSON.stringify(counter, null, 2))

  return next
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
