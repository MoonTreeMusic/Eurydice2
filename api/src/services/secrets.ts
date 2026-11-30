import { SecretClient } from '@azure/keyvault-secrets'
import { DefaultAzureCredential, ManagedIdentityCredential, TokenCredential } from '@azure/identity'
import { config } from '../config/index.js'

const KEY_VAULT_REFERENCE_PREFIX = '@Microsoft.KeyVault'

export interface KeyVaultReference {
  vaultUri: string
  secretName: string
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

  const client = new SecretClient(reference.vaultUri, getCredential())
  const secret = await client.getSecret(reference.secretName)

  if (!secret.value) {
    throw new Error(`Key Vault secret "${reference.secretName}" has no value`)
  }

  return secret.value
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
}
