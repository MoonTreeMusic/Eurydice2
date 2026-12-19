const { withAndroidManifest } = require('expo/config-plugins')
const { signatureHash } = require('./debugKeystore')

/**
 * MSAL needs an activity that can take the redirect back from the browser:
 *
 *     msauth://<package>/<signature hash>
 *
 * The manifest is generated, so the activity is added here. The path has to
 * carry the hash of the certificate the app is signed with, which is the same
 * hash the app registration holds.
 */
module.exports = function withMsalRedirect(config) {
  return withAndroidManifest(config, (config) => {
    const packageName = config.android?.package

    if (!packageName) {
      throw new Error('The Android package name is missing from app.json.')
    }

    const hash = signatureHash()
    const application = config.modResults.manifest.application?.[0]

    if (!application) {
      throw new Error('The Android manifest has no application element.')
    }

    application.activity = application.activity || []
    application.activity.push({
      $: {
        'android:name': 'com.microsoft.identity.client.BrowserTabActivity',
        'android:exported': 'true',
      },
      'intent-filter': [
        {
          $: {
            'android:exported': 'true',
          },
          action: [
            {
              $: {
                'android:name': 'android.intent.action.VIEW',
              },
            },
          ],
          category: [
            {
              $: {
                'android:name': 'android.intent.category.DEFAULT',
              },
            },
            {
              $: {
                'android:name': 'android.intent.category.BROWSABLE',
              },
            },
          ],
          data: [
            {
              $: {
                'android:host': packageName,
                'android:path': `/${hash}`,
                'android:scheme': 'msauth',
              },
            },
          ],
        },
      ],
    })

    console.log(`[withMsalRedirect] the browser activity answers msauth://${packageName}/${hash}`)

    return config
  })
}
