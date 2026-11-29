/**
 * Makes a user-supplied filename safe to use in a filesystem path or a blob
 * name.
 *
 * The scan endpoint accepts arbitrary filenames from the client, so the value
 * is untrusted: it may contain directory separators (path traversal out of the
 * temp directory), control characters (log injection) or be long enough to
 * exceed path limits.
 */
export function sanitizeFilename(filename: string): string {
  const base = filename.replace(/\\/g, '/').split('/').pop() ?? ''

  // Drop control characters and anything that is not a filename character.
  const cleaned = base
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[<>:"|?*]/g, '_')
    .replace(/^\.+/, '')
    .trim()

  if (!cleaned) {
    return 'track'
  }

  // Keep the extension, cap the stem so the full name stays well within the
  // limits of both the filesystem and Azure blob names.
  const dotIndex = cleaned.lastIndexOf('.')
  const stem = dotIndex > 0 ? cleaned.slice(0, dotIndex) : cleaned
  const extension = dotIndex > 0 ? cleaned.slice(dotIndex) : ''

  return `${stem.slice(0, 120)}${extension.slice(0, 20)}`
}
