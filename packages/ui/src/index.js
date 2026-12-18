/**
 * The shared components.
 *
 * They render the same data on every platform and hold no platform-specific
 * behaviour. What they do still reach for is the DOM — the class names come
 * from a stylesheet, and the markup is HTML. That is what the React Native
 * port replaces; until then the desktop renders them and the mobile app
 * cannot.
 */

export { AccessRequestDialog } from './components/AccessRequestDialog.jsx'
export { AdminView } from './components/AdminView.jsx'
export { AlbumsView } from './components/AlbumsView.jsx'
export { ArtistsView } from './components/ArtistsView.jsx'
export { ContextMenu } from './components/ContextMenu.jsx'
export { LibraryView } from './components/LibraryView.jsx'
export { PlayerBar } from './components/PlayerBar.jsx'
export { PlaylistsView } from './components/PlaylistsView.jsx'
export { PromptDialog } from './components/PromptDialog.jsx'
export { SeekBar } from './components/SeekBar.jsx'
export { TrackTable } from './components/TrackTable.jsx'
export { ViewTabs, VIEWS } from './components/ViewTabs.jsx'
export { VolumeControl } from './components/VolumeControl.jsx'
export { buildTrackMenuItems } from './components/trackMenu.js'

export { useAccessRequest } from './hooks/useAccessRequest.js'
