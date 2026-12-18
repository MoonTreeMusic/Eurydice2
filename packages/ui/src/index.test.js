import { describe, it, expect } from 'vitest'
import * as ui from './index.js'

// The entry point is what the apps import by name. A re-export of something
// that is not exported is a load-time error in the browser and nothing else,
// so it is checked here rather than found on a screen.
const EXPORTS = [
  'AccessRequestDialog',
  'AdminView',
  'AlbumsView',
  'ArtistsView',
  'ContextMenu',
  'LibraryView',
  'PlayerBar',
  'PlaylistsView',
  'PromptDialog',
  'SeekBar',
  'TrackTable',
  'ViewTabs',
  'VIEWS',
  'VolumeControl',
  'buildTrackMenuItems',
  'useAccessRequest',
]

describe('the package entry point', () => {
  it('exports everything the apps import', () => {
    for (const name of EXPORTS) {
      expect(ui[name], name).toBeDefined()
    }
  })
})
