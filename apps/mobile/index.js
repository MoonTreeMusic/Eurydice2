import { LogBox } from 'react-native'
import { registerRootComponent } from 'expo'

import App from './App'

// React Native's own SafeAreaView is deprecated, and the notice it logs sits
// over the bottom of the screen, where the player's controls are. The phone
// should use react-native-safe-area-context instead.
LogBox.ignoreLogs(['SafeAreaView has been deprecated'])

registerRootComponent(App)
