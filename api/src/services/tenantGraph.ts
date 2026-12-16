import { DefaultAzureCredential, ManagedIdentityCredential } from '@azure/identity'
import type { TokenCredential } from '@azure/core-auth'
import { config } from '../config/index.js'

const GRAPH_ROOT = 'https://graph.microsoft.com/v1.0'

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
 * Forgets the cached Graph token.
 *
 * The token is cached for the life of the process, which also fixes the
 * identity it was issued for. Tests need to change that.
 */
export function resetGraphTokenCache(): void {
  cachedToken = undefined
}

/**
 * The identity the API invites people as.
 *
 * The App Service's managed identity holds the `User.Invite.All` app role on
 * Microsoft Graph, so nothing has to be stored: there is no client secret in
 * Key Vault and no credential in the app settings.
 */
function graphCredential(): TokenCredential {
  if (config.azure.managedIdentityClientId) {
    return new ManagedIdentityCredential(config.azure.managedIdentityClientId)
  }

  // Local development has no managed identity, so the developer's own
  // credential is used instead. It needs Graph permissions of its own.
  return new DefaultAzureCredential()
}

/**
 * A token for Microsoft Graph.
 *
 * The token is cached until shortly before it expires. Graph refuses an
 * app-only token if B2B invitations are disabled on the tenant, and answers
 * 403 when the identity does not hold `User.Invite.All`.
 */
async function graphToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.value
  }

  const credential = graphCredential()
  const accessToken = await credential.getToken('https://graph.microsoft.com/.default')

  if (!accessToken) {
    throw new Error(
      'Could not get a Graph token. The managed identity needs the User.Invite.All app role on ' +
        'Microsoft Graph, and the tenant needs B2B invitations enabled.'
    )
  }

  cachedToken = {
    value: accessToken.token,
    expiresAt: accessToken.expiresOnTimestamp,
  }

  return accessToken.token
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
      `Could not invite ${email}: ${response.status} ${detail}. ` +
        'The inviting identity needs the User.Invite.All app role on Microsoft Graph, and ' +
        'the tenant needs B2B invitations enabled.'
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
