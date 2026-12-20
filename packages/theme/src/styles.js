/**
 * The styles, as React Native style objects.
 *
 * React Native has no stylesheet, so every rule the desktop used to carry in
 * CSS is an object here. They are plain objects rather than the result of
 * `StyleSheet.create`, because the theme package should not depend on
 * React Native to be read, and because the two are the same thing now.
 *
 * Properties that only the browser understands â€” the scrollbar, the outline
 * on focus, the app region that makes the window draggable â€” are not here.
 * The desktop keeps those in a small stylesheet of its own.
 */

import { colors, radii, spacing } from './tokens.js'

const border = { borderWidth: 1, borderColor: colors.border }

export const styles = {
  app: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  appHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  appTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.accent,
    letterSpacing: 0.05,
  },
  appMain: {
    flex: 1,
    overflow: 'hidden',
  },
  headerActions: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  scanStatus: {
    fontSize: 12,
    color: colors.textMuted,
  },

  /* Buttons */
  btnIcon: {
    backgroundColor: colors.surface2,
    ...border,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: radii.sm,
  },
  btnIconHovered: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  // React Native has no inheritance, so the label carries its own colour.
  btnIconLabel: {
    color: colors.text,
    fontSize: 12,
  },
  btnIconLabelHovered: {
    color: colors.onAccent,
  },
  btnPrimary: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  btnPrimaryHovered: {
    backgroundColor: colors.accentHover,
    borderColor: colors.accentHover,
  },
  btnPrimaryLabel: {
    color: colors.onAccent,
    fontSize: 12,
  },
  btnLink: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    color: colors.accent,
    fontSize: 14,
    padding: 4,
    textDecorationLine: 'underline',
  },
  btnLinkHovered: {
    color: colors.accentHover,
  },

  /* Player */
  playerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingVertical: 10,
    paddingHorizontal: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
    height: 72,
  },
  playerBarInfo: {
    width: 200,
    overflow: 'hidden',
  },
  playerBarTitle: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.text,
  },
  playerBarArtist: {
    fontSize: 12,
    color: colors.textMuted,
  },
  playerBarIdle: {
    fontSize: 12,
    color: colors.textMuted,
  },
  playerBarCenter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  playerBarControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  btnPlay: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accent,
    borderWidth: 0,
    color: colors.onAccent,
    fontSize: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPlayHovered: {
    backgroundColor: colors.accentHover,
    transform: [{ scale: 1.05 }],
  },
  btnPlayDisabled: {
    opacity: 0.4,
  },
  btnSkip: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'transparent',
    borderWidth: 0,
    color: colors.text,
    fontSize: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnSkipHovered: {
    backgroundColor: colors.surface2,
    color: colors.accent,
  },
  btnSkipDisabled: {
    opacity: 0.4,
  },
  btnToggle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'transparent',
    borderWidth: 0,
    color: colors.textMuted,
    fontSize: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnToggleLabel: {
    fontSize: 16,
    color: colors.textMuted,
  },
  btnToggleLabelActive: {
    color: colors.accentHover,
  },
  btnToggleHovered: {
    backgroundColor: colors.surface2,
    color: colors.text,
  },
  btnToggleActive: {
    color: colors.accentHover,
  },
  /** The small dot under an active toggle, like common music players. */
  btnToggleDot: {
    position: 'absolute',
    bottom: 2,
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.accent,
  },
  btnToggleRing: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.accent,
  },

  /* Seek bar */
  seekBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  time: {
    fontSize: 11,
    color: colors.textMuted,
    minWidth: 32,
  },
  timeLast: {
    textAlign: 'right',
  },
  seekTrack: {
    flex: 1,
    height: 4,
    backgroundColor: colors.border,
    borderRadius: 2,
    paddingVertical: 6,
    marginVertical: -6,
  },
  seekFill: {
    height: 4,
    backgroundColor: colors.accent,
    borderRadius: 2,
    position: 'absolute',
    top: 6,
    left: 0,
  },
  seekThumb: {
    width: 10,
    height: 10,
    backgroundColor: colors.thumb,
    borderRadius: 5,
    position: 'absolute',
    top: 1,
    opacity: 0,
  },
  seekThumbVisible: {
    opacity: 1,
  },

  /* Volume */
  volumeControl: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  volumeIcon: {
    fontSize: 14,
  },
  volumeSlider: {
    width: 80,
    height: 20,
  },

  /* Tabs and search */
  viewTabs: {
    flexDirection: 'row',
    gap: 4,
    marginLeft: 24,
  },
  viewTab: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: radii.md,
  },
  viewTabHovered: {
    backgroundColor: colors.surface2,
  },
  viewTabActive: {
    backgroundColor: colors.accentHover,
  },
  // React Native has no inheritance: a Text does not take its colour from
  // the View around it, so every coloured label needs its own rule.
  viewTabLabel: {
    color: colors.textMuted,
    fontSize: 13,
  },
  viewTabLabelHovered: {
    color: colors.text,
  },
  viewTabLabelActive: {
    color: colors.accentDark,
  },
  searchInput: {
    backgroundColor: colors.bg,
    ...border,
    borderRadius: radii.md,
    color: colors.text,
    paddingVertical: 5,
    paddingHorizontal: 10,
    fontSize: 13,
    width: 200,
  },
  searchInputFocused: {
    borderColor: colors.accent,
  },

  /* Library layout */
  library: {
    flexDirection: 'row',
    flex: 1,
    overflow: 'hidden',
  },
  artistSidebar: {
    width: 200,
    borderRightWidth: 1,
    borderRightColor: colors.border,
    backgroundColor: colors.surface,
  },
  sectionLabel: {
    paddingTop: 10,
    paddingBottom: 6,
    paddingHorizontal: 14,
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  artistItem: {
    paddingVertical: 7,
    paddingHorizontal: 14,
    fontSize: 13,
    borderLeftWidth: 2,
    borderLeftColor: 'transparent',
    color: colors.text,
  },
  artistItemHovered: {
    backgroundColor: colors.surface2,
  },
  artistItemActive: {
    backgroundColor: colors.active,
    borderLeftColor: colors.accent,
    color: colors.accentHover,
  },
  albumPanel: {
    flex: 1,
    paddingVertical: 16,
    paddingHorizontal: spacing.lg,
  },
  albumBlock: {
    marginBottom: 28,
  },
  albumTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    marginBottom: 4,
  },

  /* Track table */
  trackTable: {
    width: '100%',
  },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  trackRowHovered: {
    backgroundColor: colors.surface2,
  },
  trackRowActive: {
    backgroundColor: colors.active,
  },
  trackNum: {
    width: 28,
    paddingTop: 5,
    paddingBottom: 5,
    paddingLeft: 8,
    paddingRight: 4,
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'right',
  },
  trackTitleCell: {
    flex: 1,
    paddingVertical: 5,
    paddingHorizontal: 8,
    fontSize: 13,
    color: colors.text,
  },
  trackTitleCellActive: {
    color: colors.accentHover,
  },
  trackMetaCell: {
    width: 220,
    paddingVertical: 5,
    paddingHorizontal: 8,
    fontSize: 12,
    color: colors.textMuted,
  },
  trackDur: {
    width: 48,
    paddingTop: 5,
    paddingBottom: 5,
    paddingLeft: 4,
    paddingRight: 8,
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'right',
  },
  trackDurActive: {
    color: colors.accentHover,
  },

  /* Playlists */
  playlists: {
    flexDirection: 'row',
    flex: 1,
    overflow: 'hidden',
  },
  playlistSidebar: {
    width: 220,
    borderRightWidth: 1,
    borderRightColor: colors.border,
    backgroundColor: colors.surface,
  },
  playlistSidebarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    paddingBottom: 8,
    paddingLeft: 14,
    paddingRight: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  playlistEmptyHint: {
    padding: 14,
    fontSize: 12,
    color: colors.textMuted,
  },
  playlistItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: 8,
    paddingHorizontal: 14,
    fontSize: 13,
  },
  playlistItemHovered: {
    backgroundColor: colors.surface2,
  },
  playlistItemActive: {
    backgroundColor: colors.surface2,
    color: colors.accentHover,
  },
  playlistName: {
    flex: 1,
  },
  playlistCount: {
    fontSize: 11,
    color: colors.textMuted,
  },
  playlistPanel: {
    flex: 1,
    paddingVertical: 16,
    paddingHorizontal: spacing.lg,
  },
  playlistPanelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  playlistPanelTitle: {
    fontSize: 18,
    fontWeight: '700',
  },

  /* Albums */
  albumHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingBottom: 8,
    marginBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  albumArt: {
    width: 44,
    height: 44,
    borderRadius: radii.sm,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 20,
    color: colors.textMuted,
  },
  albumArtist: {
    fontSize: 12,
    color: colors.textMuted,
  },

  /* Views */
  flatPanel: {
    flex: 1,
    paddingVertical: 16,
    paddingHorizontal: spacing.lg,
  },
  viewEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    textAlign: 'center',
    color: colors.textMuted,
    fontSize: 13,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    color: colors.textMuted,
  },
  emptyIcon: {
    fontSize: 48,
    opacity: 0.3,
  },
  emptyMessage: {
    fontSize: 15,
  },

  /* Context menu */
  contextMenu: {
    zIndex: 1000,
    minWidth: 160,
    padding: 4,
    backgroundColor: colors.surface2,
    ...border,
    borderRadius: radii.md,
    boxShadow: '0 6px 24px rgba(0, 0, 0, 0.5)',
  },
  contextMenuItem: {
    width: '100%',
    textAlign: 'left',
    paddingVertical: 7,
    paddingHorizontal: 10,
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderRadius: radii.sm,
    color: colors.text,
    fontSize: 13,
  },
  contextMenuItemHovered: {
    backgroundColor: colors.surface,
  },
  contextMenuItemDisabled: {
    opacity: 0.4,
  },
  contextMenuItemDanger: {
    color: colors.danger,
  },
  contextMenuItemDangerHovered: {
    backgroundColor: 'rgba(224, 75, 75, 0.12)',
  },
  contextMenuSeparator: {
    height: 1,
    marginVertical: 4,
    marginHorizontal: 6,
    backgroundColor: colors.border,
  },

  /* Modals */
  modalOverlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 2000,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modal: {
    width: 320,
    maxWidth: '90%',
    backgroundColor: colors.surface2,
    ...border,
    borderRadius: 8,
    boxShadow: '0 10px 40px rgba(0, 0, 0, 0.6)',
    padding: 18,
  },
  modalTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
    marginBottom: spacing.md,
  },
  modalInput: {
    backgroundColor: colors.bg,
    ...border,
    borderRadius: radii.md,
    color: colors.text,
    paddingVertical: 8,
    paddingHorizontal: 10,
    fontSize: 14,
  },
  modalInputFocused: {
    borderColor: colors.accent,
  },
  modalHelp: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 18,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    marginTop: spacing.md,
  },

  /* Sign in */
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 18,
    color: colors.textMuted,
  },
  loginScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 20,
  },
  loginTitle: {
    fontSize: 32,
    color: colors.accent,
    letterSpacing: 0.1,
  },
  loginSubtitle: {
    color: colors.textMuted,
    marginBottom: 20,
  },
  loginButton: {
    paddingVertical: 12,
    paddingHorizontal: 32,
    fontSize: 16,
    borderRadius: 8,
  },
  loginError: {
    color: colors.danger,
    maxWidth: 400,
    textAlign: 'center',
    padding: 10,
    backgroundColor: 'rgba(224, 75, 75, 0.1)',
    borderRadius: radii.sm,
  },
  accessStatus: {
    alignItems: 'center',
    gap: spacing.md,
    maxWidth: 420,
    textAlign: 'center',
    color: colors.textMuted,
  },
  accessActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
  },
  accessHint: {
    color: colors.textMuted,
    fontSize: 13,
    maxWidth: 420,
    textAlign: 'center',
  },

  /* Administration */
  adminView: {
    flex: 1,
    padding: 20,
  },
  adminTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
  },
  adminHelp: {
    color: colors.textMuted,
    fontSize: 13,
    marginBottom: 16,
    maxWidth: 640,
  },
  adminTable: {
    width: '100%',
  },
  adminTableCell: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    fontSize: 14,
  },
  adminTableHeaderCell: {
    color: colors.textMuted,
    fontWeight: '600',
    fontSize: 12,
  },
  adminActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'flex-end',
  },
}


