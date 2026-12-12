/**
 * Makes a user-supplied filename safe to use in a filesystem path or a blob
 * name.
 *
 * The upload endpoint accepts arbitrary filenames from the client, so the value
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

/**
 * The filename to keep as metadata and show to the user.
 *
 * The path is discarded and control characters are stripped, but the rest of
 * the name is kept as the user wrote it. The file name is metadata now, not
 * part of a blob path, so it does not have to be reduced to a safe subset.
 */
export function sanitizeDisplayFilename(filename: string): string {
  const base = filename.replace(/\\/g, '/').split('/').pop() ?? ''
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\x00-\x1f\x7f]/g, '').trim()
  return cleaned.slice(0, 255)
}

/**
 * The lowercased extension of a file name, including the dot.
 *
 * ffprobe detects the format from the content, but it is more reliable with
 * the extension present, so the temporary file keeps it.
 */
export function fileExtension(filename: string): string {
  const dotIndex = filename.lastIndexOf('.')
  if (dotIndex <= 0 || dotIndex === filename.length - 1) return ''
  return filename.slice(dotIndex).toLowerCase()
}
