/**
 * A bare resource URI is not a valid scope. Entra splits it at the second
 * slash, reads the resource as "api:/" and the rest as a scope name, and
 * answers AADSTS500011 because no resource principal called "api:/" exists.
 * The scope has to name a permission on the resource, so ask for the default
 * set — the delegated permissions configured against this resource.
 */
export function apiScopeFor(audience) {
  if (!audience) return ''
  return audience.endsWith('/.default') ? audience : `${audience}/.default`
}
