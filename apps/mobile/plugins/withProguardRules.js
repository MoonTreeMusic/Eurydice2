const fs = require('fs')
const path = require('path')
const { withDangerousMod } = require('expo/config-plugins')

/**
 * The classes MSAL reaches for that the shrinker cannot see.
 *
 * The Tink classes are optional at runtime, and the display-mask one is the
 * library that is no longer published anywhere, so R8 cannot find them and
 * warns about each. The release build fails on the warning:
 *
 *     Missing classes detected while running R8
 *
 * The rules are appended to the app's own, which the template regenerates on
 * every prebuild.
 */
const DONT_WARN_RULES = `
# Classes MSAL's dependencies reach for that the shrinker cannot see.
-dontwarn com.google.crypto.tink.subtle.Ed25519Sign$KeyPair
-dontwarn com.google.crypto.tink.subtle.Ed25519Sign
-dontwarn com.google.crypto.tink.subtle.Ed25519Verify
-dontwarn com.google.crypto.tink.subtle.X25519
-dontwarn com.microsoft.device.display.DisplayMask
-dontwarn edu.umd.cs.findbugs.annotations.SuppressFBWarnings
`

module.exports = function withProguardRules(config) {
  return withDangerousMod(config, [
    'android',
    async (config) => {
      const rules = path.join(
        config.modRequest.projectRoot,
        'android',
        'app',
        'proguard-rules.pro'
      )

      if (fs.existsSync(rules)) {
        const content = fs.readFileSync(rules, 'utf8')

        if (!content.includes('Ed25519Sign')) {
          fs.writeFileSync(rules, `${content}${DONT_WARN_RULES}`, 'utf8')
          console.log(`[withProguardRules] added the missing-class rules to ${rules}`)
        }
      }

      return config
    },
  ])
}
