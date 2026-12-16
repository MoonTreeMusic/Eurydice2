import { SecretClient } from '@azure/keyvault-secrets'
import { DefaultAzureCredential, ManagedIdentityCredential, TokenCredential } from '@azure/identity'
import { config } from '../config/index.js'

const KEY_VAULT_REFERENCE_PREFIX = '@Microsoft.KeyVault'

export interface KeyVaultReference {
  vaultUri: string
  secretName: string
}

/**
 * Why a Key Vault reference could not be resolved.
 *
 * These are fixed literals. The SDK error carries the secret reference in its
 * message, and the reference is read from the environment, so nothing derived
 * from that error may reach a log — see the `js/clear-text-logging` rule.
 */
export type SecretFailureReason =
  | 'access denied'
  | 'secret not found'
  | 'secret has no value'
  | 'unknown error'

/**
 * A Key Vault reference that could not be resolved.
 *
 * Carries a reason rather than the underlying error, so the failure can be
 * reported without disclosing the reference it was trying to resolve.
 */
export class SecretResolutionError extends Error {
  constructor(readonly reason: SecretFailureReason) {
    super(`Key Vault reference could not be resolved: ${reason}`)
    this.name = 'SecretResolutionError'
  }
}

/**
 * Maps an SDK failure onto a fixed reason.
 *
 * Nothing is carried over from the error object: its message embeds the secret
 * reference, which comes from the environment, and logging any part of it
 * would write that reference to the logs.
 */
export function classifySecretFailure(error: unknown): SecretFailureReason {
  const failure = error as { code?: string; statusCode?: number } | undefined
  const status = failure?.statusCode
  const code = failure?.code

  if (status === 403 || code === 'Forbidden') return 'access denied'
  if (status === 404 || code === 'ResourceNotFound') return 'secret not found'
  return 'unknown error'
}

/**
 * The reason for a failed resolution, as a fixed literal.
 *
 * Anything that is not a {@link SecretResolutionError} — including the raw SDK
 * error — is reported as `unknown error` rather than inspected.
 */
export function describeSecretFailure(error: unknown): SecretFailureReason {
  return error instanceof SecretResolutionError ? error.reason : 'unknown error'
}

/**
 * Parses an App Service Key Vault reference.
 *
 * The reference is the value stored in an app setting:
 *   @Microsoft.KeyVault(SecretUri=https://<vault>.vault.azure.net/secrets/<name>)
 * App Service is supposed to resolve those into the real secret value before
 * the app starts, but on this app it passes the reference through unchanged.
 * Resolving it here keeps the secret in Key Vault and out of app settings,
 * and works the same in App Service, a container or a VM.
 */
export function parseKeyVaultReference(value: string): KeyVaultReference | null {
  if (!value.startsWith(KEY_VAULT_REFERENCE_PREFIX)) return null

  const match = value.match(/SecretUri=([^,)]+)\/secrets\/([^,)]+)/)
  if (!match) return null

  return { vaultUri: match[1], secretName: match[2] }
}

export function isKeyVaultReference(value?: string): boolean {
  return !!value && parseKeyVaultReference(value) !== null
}

let credential: TokenCredential | undefined

function getCredential(): TokenCredential {
  if (!credential) {
    credential = config.azure.managedIdentityClientId
      ? new ManagedIdentityCredential(config.azure.managedIdentityClientId)
      : new DefaultAzureCredential()
  }
  return credential
}

/**
 * Resolves a setting value that may be a Key Vault reference.
 *
 * A plain value is returned unchanged (local development). A reference is
 * looked up in Key Vault using the app's managed identity.
 */
export async function resolveSecret(value?: string): Promise<string | undefined> {
  if (!value) return undefined

  const reference = parseKeyVaultReference(value)
  if (!reference) return value

  try {
    const client = new SecretClient(reference.vaultUri, getCredential())
    const secret = await client.getSecret(reference.secretName)

    if (!secret.value) {
      throw new SecretResolutionError('secret has no value')
    }

    return secret.value
  } catch (error) {
    // The SDK error is discarded here rather than reported: it embeds the
    // reference, which is read from the environment.
    if (error instanceof SecretResolutionError) {
      throw error
    }
    throw new SecretResolutionError(classifySecretFailure(error))
  }
}

/**
 * Replaces Key Vault references in the config with the real secret values.
 *
 * Called once at startup, before the app validates its configuration or
 * serves any request.
 */
export async function hydrateSecrets(): Promise<void> {
  config.auth.aliasPepper =
    (await resolveSecret(config.auth.aliasPepper)) ?? config.auth.aliasPepper

  config.azure.storageAccountKey =
    (await resolveSecret(config.azure.storageAccountKey)) ?? config.azure.storageAccountKey

  config.graph.clientSecret =
    (await resolveSecret(config.graph.clientSecret)) ?? config.graph.clientSecret
}
