const { withAppBuildGradle } = require('expo/config-plugins')
const { keystorePath } = require('./debugKeystore')

/**
 * The debug build has to be signed with the keystore whose certificate hash is
 * registered in the app registration, because that hash is part of the Android
 * redirect URI (`msauth://<package>/<hash>`).
 *
 * The template signs with the keystore it ships in `android/app`, which is a
 * different certificate from the one in the developer's home directory, so
 * the built app's redirect URI would not match the registered one.
 */
module.exports = function withDebugKeystore(config) {
  return withAppBuildGradle(config, (config) => {
    const keystore = keystorePath()
    const escaped = keystore.replace(/\\/g, '\\\\')
    const original = "storeFile file('debug.keystore')"

    if (!config.modResults.contents.includes(original)) {
      throw new Error('Could not find the debug signing config to point at the keystore.')
    }

    config.modResults.contents = config.modResults.contents.replace(
      original,
      `storeFile file('${escaped}')`
    )

    console.log(`[withDebugKeystore] the debug build signs with ${keystore}`)

    return config
  })
}
