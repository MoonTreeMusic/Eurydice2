export interface Track {
  id: string
  path: string
  originalFilename: string
  mimeType: string
  title: string
  artist: string
  album: string
  trackNumber: number
  duration: number
  scannedAt: number
}

export interface Playlist {
  id: string
  name: string
  trackIds: string[]
  createdAt: number
}

export interface Library {
  tracks: Track[]
  playlists: Playlist[]
  settings: Record<string, unknown>
}

export interface PlaylistWithTracks extends Playlist {
  tracks: Track[]
}

export interface AudioUrlResponse {
  url: string
  expiresAt: number
}

export interface ApiError {
  error: string
  message: string
  statusCode: number
}
