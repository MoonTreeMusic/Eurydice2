import { config } from '../config/index.js'

const GRAPH_ROOT = 'https://graph.microsoft.com/v1.0'
const LOGIN_ROOT = 'https://login.microsoftonline.com'

export interface GraphError extends Error {
  status?: number
  code?: string
}

export interface InvitedGuest {
  /** The guest's user principal name, which is not the invited address. */
  userPrincipalName: string
  status: string
}

let cachedToken: { value: string; expiresAt: number } | undefined

/**
 * A client-credentials token for Microsoft Graph.
 *
 * The token is cached until shortly before it expires. Graph rejects an
 * app-only token if B2B invitations are disabled on the tenant, and answers
 * 403 for a service principal without `User.Invite.All`.
 */
async function graphToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.value
  }

  const secret = config.graph.clientSecret
  if (!secret) {
    throw new Error(
      'AZURE_GRAPH_CLIENT_SECRET is not configured, so access requests cannot be granted.'
    )
  }

  const body = new URLSearchParams({
    client_id: config.auth.clientId,
    client_secret: secret,
    scope: 'https://graph.microsoft.com/.default',
    grant_type: 'client_credentials',
  })

  const response = await fetch(`${LOGIN_ROOT}/${config.auth.tenantId}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  })

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw graphError(response.status, `Could not get a Graph token: ${response.status} ${detail}`)
  }

  const payload = (await response.json()) as { access_token: string; expires_in: number }
  cachedToken = {
    value: payload.access_token,
    expiresAt: Date.now() + payload.expires_in * 1000,
  }

  return payload.access_token
}

function graphError(status: number, message: string): GraphError {
  const error = new Error(message) as GraphError
  error.status = status
  return error
}

/**
 * Invites an address into the tenant as a guest.
 *
 * This is the B2B invitation, which is how somebody with no Entra account
 * gets one: Entra emails them a redemption link, and the guest only becomes
 * usable once they accept it. The tenant stays closed to self-service sign-up.
 *
 * Returns the guest's user principal name, which is *not* the invited address:
 * Entra rewrites the local part, so `a.b@example.com` becomes
 * `a_b_example.com#EXT#@tenant.onmicrosoft.com`. The approval is recorded
 * against both, because a token may carry either.
 */
export async function inviteGuest(
  email: string,
  displayName: string,
  redirectUrl: string
): Promise<InvitedGuest> {
  const token = await graphToken()

  const response = await fetch(`${GRAPH_ROOT}/invitations`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      invitedUserEmailAddress: email,
      invitedUserDisplayName: displayName,
      inviteRedirectUrl: redirectUrl,
      sendInvitationMessage: true,
    }),
  })

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw graphError(
      response.status,
      `Could not invite ${email}: ${response.status} ${detail}`
    )
  }

  const invitation = (await response.json()) as {
    status?: string
    invitedUser?: { userPrincipalName?: string }
  }

  return {
    userPrincipalName: invitation.invitedUser?.userPrincipalName ?? '',
    status: invitation.status ?? 'Unknown',
  }
}
