/**
 * The shared core of Eurydice: the API client, the types it exchanges, and the
 * small pieces of domain logic both clients need.
 *
 * Nothing here assumes a platform. The sign-in implementation is injected, the
 * configuration is injected, and the API is the same everywhere.
 */

export { ApiError, EurydiceApiClient, apiClient } from './api/client.js'
export { apiScopeFor } from './api/config.js'
export { formatDuration } from './format.js'
export { groupByAlbum, groupByArtist, sortAlbumTracks } from './library.js'
export {
  buildShuffleQueue,
  fisherYates,
  nextIndex,
  nextRepeat,
  prevIndex,
} from './queue.js'
export { trackMatchesQuery } from './search.js'
