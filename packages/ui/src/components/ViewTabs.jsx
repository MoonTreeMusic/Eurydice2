import { Pressable, Text, View } from 'react-native'
import { styles } from '@eurydice/theme'
import { selectedProps } from '../platform/selectedProps.js'

export const VIEWS = [
  { id: 'library', label: 'Library' },
  { id: 'albums', label: 'Albums' },
  { id: 'artists', label: 'Artists' },
  { id: 'playlists', label: 'Playlists' },
]

export function ViewTabs({ view, onChange, views = VIEWS }) {
  return (
    <View style={styles.viewTabs} accessibilityRole="tablist">
      {views.map((v) => {
        const active = view === v.id

        return (
          <Pressable
            key={v.id}
            onPress={() => onChange(v.id)}
            accessibilityRole="tab"
            {...selectedProps(active)}
            style={({ hovered }) => [
              styles.viewTab,
              hovered && styles.viewTabHovered,
              active && styles.viewTabActive,
            ]}
          >
            {({ hovered }) => (
              <Text
                style={[
                  styles.viewTabLabel,
                  hovered && styles.viewTabLabelHovered,
                  active && styles.viewTabLabelActive,
                ]}
              >
                {v.label}
              </Text>
            )}
          </Pressable>
        )
      })}
    </View>
  )
}
