import { Platform } from 'react-native'

/**
 * How to mark something as selected, on whichever platform this is.
 *
 * React Native Web deprecated `accessibilityState.selected` in favour of
 * `aria-selected`, which native React Native does not accept. So the two
 * platforms are told differently, in one place.
 */
export function selectedProps(selected) {
  if (Platform.OS === 'web') {
    return { 'aria-selected': selected }
  }

  return { accessibilityState: { selected } }
}
