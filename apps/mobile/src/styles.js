import { StyleSheet } from 'react-native'
import { colors, radii, spacing, styles as themeStyles } from '@eurydice/theme'

/**
 * The phone's styles.
 *
 * The theme holds the styles both platforms share; these are the ones only a
 * phone has, because it stacks its views in a column and reaches them with a
 * finger rather than a cursor.
 */
export const styles = {
  ...themeStyles,
  ...StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.bg,
    },
    title: {
      fontSize: 28,
      color: colors.accent,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
    },
    content: {
      flex: 1,
    },
    section: {
      marginBottom: spacing.lg,
    },
    sectionTitle: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.text,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      paddingBottom: 2,
    },
    sectionSubtitle: {
      fontSize: 12,
      color: colors.textMuted,
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.xs,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
    },
    rowActive: {
      backgroundColor: colors.active,
    },
    rowText: {
      flex: 1,
    },
    rowTitle: {
      fontSize: 14,
      color: colors.text,
    },
    rowTitleActive: {
      color: colors.accentHover,
    },
    rowMeta: {
      fontSize: 12,
      color: colors.textMuted,
    },
    rowDuration: {
      fontSize: 12,
      color: colors.textMuted,
      marginLeft: spacing.sm,
    },
    back: {
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
    },
    backLabel: {
      fontSize: 14,
      color: colors.accent,
    },
    empty: {
      padding: spacing.lg,
      color: colors.textMuted,
      fontSize: 13,
    },
    button: {
      backgroundColor: colors.accent,
      borderRadius: radii.md,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      alignItems: 'center',
      marginHorizontal: spacing.lg,
      marginBottom: spacing.md,
    },
    buttonLabel: {
      color: colors.onAccent,
      fontSize: 15,
    },
    error: {
      color: colors.danger,
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.sm,
    },
    player: {
      borderTopWidth: 1,
      borderTopColor: colors.border,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.sm,
      paddingBottom: spacing.xs,
    },
    playerTitle: {
      fontSize: 14,
      fontWeight: '500',
      color: colors.text,
    },
    playerArtist: {
      fontSize: 12,
      color: colors.textMuted,
      paddingBottom: spacing.xs,
    },
    playerControls: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.lg,
      paddingVertical: spacing.xs,
    },
    playerButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
    },
    playerButtonPlay: {
      backgroundColor: colors.accent,
    },
    playerButtonSkip: {
      width: 36,
      height: 36,
      borderRadius: 18,
    },
    playerGlyph: {
      fontSize: 16,
      color: colors.text,
    },
    playerGlyphPlay: {
      fontSize: 16,
      color: colors.onAccent,
    },
    volumeTrack: {
      flex: 1,
      height: 4,
      backgroundColor: colors.border,
      borderRadius: 2,
      paddingVertical: 8,
      marginVertical: -8,
    },
    volumeFill: {
      height: 4,
      backgroundColor: colors.accent,
      borderRadius: 2,
    },
  }),
}

