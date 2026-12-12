import { Router, Request, Response } from 'express'
import {
  getAllPlaylists,
  getPlaylistWithTracks,
  createPlaylist,
  renamePlaylist,
  deletePlaylist,
  addTrackToPlaylist,
  removeTrackFromPlaylist,
  reorderPlaylistTracks,
} from '../services/library.js'
import { isPlaylistId, isTrackId } from '../services/ulid.js'

const router = Router()

router.get('/', async (req: Request, res: Response) => {
  try {
    const alias = req.user!.alias
    const userAccessToken = req.user!.accessToken
    const playlists = await getAllPlaylists(alias, userAccessToken)
    res.json({ playlists })
  } catch (error) {
    console.error('Error getting playlists:', error)
    res.status(500).json({
      error: 'InternalServerError',
      message: 'Failed to get playlists',
      statusCode: 500,
    })
  }
})

router.post('/', async (req: Request, res: Response) => {
  try {
    const alias = req.user!.alias
    const userAccessToken = req.user!.accessToken
    const { name } = req.body

    if (!name || typeof name !== 'string') {
      res.status(400).json({
        error: 'BadRequest',
        message: 'name is required',
        statusCode: 400,
      })
      return
    }

    const playlist = await createPlaylist(alias, userAccessToken, name)
    res.status(201).json(playlist)
  } catch (error) {
    console.error('Error creating playlist:', error)
    res.status(500).json({
      error: 'InternalServerError',
      message: 'Failed to create playlist',
      statusCode: 500,
    })
  }
})

router.get('/:id', async (req: Request, res: Response) => {
  try {
    const alias = req.user!.alias
    const userAccessToken = req.user!.accessToken
    const playlistId = String(req.params.id)

    if (!isPlaylistId(playlistId)) {
      res.status(400).json({
        error: 'BadRequest',
        message: 'Invalid playlist ID',
        statusCode: 400,
      })
      return
    }

    const playlist = await getPlaylistWithTracks(alias, userAccessToken, playlistId)

    if (!playlist) {
      res.status(404).json({
        error: 'NotFound',
        message: 'Playlist not found',
        statusCode: 404,
      })
      return
    }

    res.json(playlist)
  } catch (error) {
    console.error('Error getting playlist:', error)
    res.status(500).json({
      error: 'InternalServerError',
      message: 'Failed to get playlist',
      statusCode: 500,
    })
  }
})

router.put('/:id', async (req: Request, res: Response) => {
  try {
    const alias = req.user!.alias
    const userAccessToken = req.user!.accessToken
    const playlistId = String(req.params.id)
    const { name } = req.body

    if (!isPlaylistId(playlistId)) {
      res.status(400).json({
        error: 'BadRequest',
        message: 'Invalid playlist ID',
        statusCode: 400,
      })
      return
    }

    if (!name || typeof name !== 'string') {
      res.status(400).json({
        error: 'BadRequest',
        message: 'name is required',
        statusCode: 400,
      })
      return
    }

    const playlist = await renamePlaylist(alias, userAccessToken, playlistId, name)

    if (!playlist) {
      res.status(404).json({
        error: 'NotFound',
        message: 'Playlist not found',
        statusCode: 404,
      })
      return
    }

    res.json(playlist)
  } catch (error) {
    console.error('Error renaming playlist:', error)
    res.status(500).json({
      error: 'InternalServerError',
      message: 'Failed to rename playlist',
      statusCode: 500,
    })
  }
})

router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const alias = req.user!.alias
    const userAccessToken = req.user!.accessToken
    const playlistId = String(req.params.id)

    if (!isPlaylistId(playlistId)) {
      res.status(400).json({
        error: 'BadRequest',
        message: 'Invalid playlist ID',
        statusCode: 400,
      })
      return
    }

    await deletePlaylist(alias, userAccessToken, playlistId)
    res.status(204).send()
  } catch (error) {
    console.error('Error deleting playlist:', error)
    res.status(500).json({
      error: 'InternalServerError',
      message: 'Failed to delete playlist',
      statusCode: 500,
    })
  }
})

router.post('/:id/tracks', async (req: Request, res: Response) => {
  try {
    const alias = req.user!.alias
    const userAccessToken = req.user!.accessToken
    const playlistId = String(req.params.id)
    const { trackId } = req.body

    if (!isPlaylistId(playlistId)) {
      res.status(400).json({
        error: 'BadRequest',
        message: 'Invalid playlist ID',
        statusCode: 400,
      })
      return
    }

    if (typeof trackId !== 'string' || !isTrackId(trackId)) {
      res.status(400).json({
        error: 'BadRequest',
        message: 'trackId is required',
        statusCode: 400,
      })
      return
    }

    const playlist = await addTrackToPlaylist(alias, userAccessToken, playlistId, trackId)

    if (!playlist) {
      res.status(404).json({
        error: 'NotFound',
        message: 'Playlist not found',
        statusCode: 404,
      })
      return
    }

    res.json(playlist)
  } catch (error) {
    console.error('Error adding track to playlist:', error)
    res.status(500).json({
      error: 'InternalServerError',
      message: 'Failed to add track to playlist',
      statusCode: 500,
    })
  }
})

router.delete('/:id/tracks/:trackId', async (req: Request, res: Response) => {
  try {
    const alias = req.user!.alias
    const userAccessToken = req.user!.accessToken
    const playlistId = String(req.params.id)
    const trackId = String(req.params.trackId)

    if (!isPlaylistId(playlistId) || !isTrackId(trackId)) {
      res.status(400).json({
        error: 'BadRequest',
        message: 'Invalid playlist or track ID',
        statusCode: 400,
      })
      return
    }

    const playlist = await removeTrackFromPlaylist(alias, userAccessToken, playlistId, trackId)

    if (!playlist) {
      res.status(404).json({
        error: 'NotFound',
        message: 'Playlist not found',
        statusCode: 404,
      })
      return
    }

    res.json(playlist)
  } catch (error) {
    console.error('Error removing track from playlist:', error)
    res.status(500).json({
      error: 'InternalServerError',
      message: 'Failed to remove track from playlist',
      statusCode: 500,
    })
  }
})

router.put('/:id/tracks', async (req: Request, res: Response) => {
  try {
    const alias = req.user!.alias
    const userAccessToken = req.user!.accessToken
    const playlistId = String(req.params.id)
    const { trackIds } = req.body

    if (!isPlaylistId(playlistId)) {
      res.status(400).json({
        error: 'BadRequest',
        message: 'Invalid playlist ID',
        statusCode: 400,
      })
      return
    }

    if (!Array.isArray(trackIds) || !trackIds.every((id) => typeof id === 'string' && isTrackId(id))) {
      res.status(400).json({
        error: 'BadRequest',
        message: 'trackIds array is required',
        statusCode: 400,
      })
      return
    }

    const playlist = await reorderPlaylistTracks(alias, userAccessToken, playlistId, trackIds)

    if (!playlist) {
      res.status(404).json({
        error: 'NotFound',
        message: 'Playlist not found',
        statusCode: 404,
      })
      return
    }

    res.json(playlist)
  } catch (error) {
    console.error('Error reordering playlist tracks:', error)
    res.status(500).json({
      error: 'InternalServerError',
      message: 'Failed to reorder playlist tracks',
      statusCode: 500,
    })
  }
})

export default router
