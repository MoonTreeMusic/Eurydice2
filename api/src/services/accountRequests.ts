import { config } from '../config/index.js'
import {
  accountsCreatedToday,
  countOpenRequestsByEmail,
  createAccessRequest,
  findRequestByEmail,
  markRequestApproved,
  markRequestFailed,
  recordAccountCreated,
  recordApproval,
  type AccessRequest,
} from './accessRegistry.js'
import { inviteGuest } from './tenantGraph.js'

export type RequestOutcome =
  | { kind: 'created'; request: AccessRequest }
  | { kind: 'existing'; request: AccessRequest }
  | { kind: 'dailyLimit'; limit: number }
  | { kind: 'addressLimit' }
  | { kind: 'inviteFailed'; request: AccessRequest; reason: string }

/**
 * A name to show in the invitation, made from the address.
 *
 * The address is the only thing we know about the person, and Entra wants a
 * display name for a personal account.
 */
function displayNameFor(email: string): string {
  const local = email.split('@')[0] ?? email
  const words = local.split(/[._-]+/).filter(Boolean)
  if (words.length === 0) return email

  return words
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

/**
 * Grants access to somebody who asked for it.
 *
 * The tenant stays closed: an address does not become an account here, it
 * becomes an *invitation* to the tenant, and Entra emails a redemption link.
 * The guest is not usable until they accept it, which is what makes this
 * survivable — spam produces pending invitations, not working accounts.
 *
 * The approval is recorded against both the invited address and the guest's
 * user principal name, because a token may carry either: Entra rewrites the
 * local part of the principal name, so `a.b@example.com` becomes
 * `a_b_example.com#EXT#@tenant.onmicrosoft.com`.
 */
export async function requestAccess(
  email: string,
  note: string | undefined,
  redirectUrl: string
): Promise<RequestOutcome> {
  const existing = await findRequestByEmail(email)

  if (existing && existing.status === 'approved') {
    return { kind: 'existing', request: existing }
  }

  if (existing && existing.status === 'pending') {
    const open = await countOpenRequestsByEmail(email)
    if (open >= config.limits.maxOpenRequestsPerAddress) {
      return { kind: 'addressLimit' }
    }
  }

  const createdToday = await accountsCreatedToday()
  if (createdToday >= config.limits.maxNewAccountsPerDay) {
    return { kind: 'dailyLimit', limit: config.limits.maxNewAccountsPerDay }
  }

  const request = await createAccessRequest(email, note)

  try {
    const guest = await inviteGuest(email, displayNameFor(email), redirectUrl)

    await recordApproval(email, 'auto')
    if (guest.userPrincipalName) {
      await recordApproval(guest.userPrincipalName, 'auto')
    }

    await markRequestApproved(request.id)
    await recordAccountCreated()

    return { kind: 'created', request: { ...request, status: 'approved' } }
  } catch (error) {
    const reason = (error as Error).message
    await markRequestFailed(request.id, reason)

    return { kind: 'inviteFailed', request: { ...request, status: 'failed', error: reason }, reason }
  }
}
