import ffmpeg from 'fluent-ffmpeg'
import fs from 'fs'
import { config } from '../config/index.js'

// An explicit FFPROBE_PATH overrides PATH lookup; otherwise leave fluent-ffmpeg
// to resolve "ffprobe" from PATH as it normally would.
const hasExplicitPath = config.ffprobe.path.includes('/') || config.ffprobe.path.includes('\\')

if (hasExplicitPath) {
  ffmpeg.setFfprobePath(config.ffprobe.path)
}

let executableChecked = false

/**
 * Makes sure the deployed ffprobe can be executed.
 *
 * The deployment artifact is unzipped by the platform, which does not always
 * restore the Unix permission bits, so a binary that was executable in the zip
 * can arrive without the execute bit.
 */
function ensureExecutable(path: string): void {
  if (executableChecked) return
  executableChecked = true

  try {
    fs.chmodSync(path, 0o755)
  } catch {
    // The file may not be there, or the filesystem may not support it. The
    // ffprobe call reports the real failure.
  }
}

export interface FfprobeMetadata {
  title: string
  artist: string
  album: string
  trackNumber: number
  duration: number
}

export function ffprobePromisified(filePath: string): Promise<FfprobeMetadata> {
  return new Promise((resolve, reject) => {
    if (hasExplicitPath) {
      ensureExecutable(config.ffprobe.path)
    }

    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err) {
        reject(err)
        return
      }

      const tags = metadata.format.tags || {}
      const artist =
        (tags.artist as string) ||
        (tags.album_artist as string) ||
        (tags.albumartist as string) ||
        'Unknown Artist'
      const trackNumRaw = (tags.track as string) || (tags.tracknumber as string) || (tags.trkn as string) || '0'
      const trackNum = parseInt(trackNumRaw, 10) || 0

      resolve({
        title: (tags.title as string) || '',
        artist,
        album: (tags.album as string) || 'Unknown Album',
        trackNumber: trackNum,
        duration: metadata.format.duration || 0,
      })
    })
  })
}