const fs = require('fs')
const path = require('path')
const { withDangerousMod } = require('expo/config-plugins')

/**
 * `react-native-msal` ships an Android build file from 2021. Gradle 9 no
 * longer has `jcenter()`, the file asks for a React Native artifact that was
 * renamed in 0.71, and it declares SDK levels the app has moved past. The
 * build fails at configuration time with:
 *
 *     Could not find method jcenter() for arguments [] on repository container
 *
 * so the file is rewritten here, at prebuild time, with the versions the rest
 * of the project uses.
 */
const BUILD_GRADLE = `apply plugin: 'com.android.library'

def safeExtGet(prop, fallback) {
  rootProject.ext.has(prop) ? rootProject.ext.get(prop) : fallback
}

android {
  compileSdkVersion safeExtGet('Msal_compileSdkVersion', safeExtGet('compileSdkVersion', 36))
  defaultConfig {
    minSdkVersion safeExtGet('Msal_minSdkVersion', safeExtGet('minSdkVersion', 24))
    targetSdkVersion safeExtGet('Msal_targetSdkVersion', safeExtGet('targetSdkVersion', 36))
    versionCode 1
    versionName "1.0"
  }

  buildTypes {
    release {
      minifyEnabled false
    }
  }
  lint {
    disable 'GradleCompatible'
  }
  compileOptions {
    sourceCompatibility JavaVersion.VERSION_17
    targetCompatibility JavaVersion.VERSION_17
  }
}

repositories {
  google()
  mavenCentral()
}

dependencies {
  implementation 'com.facebook.react:react-android'
  // MSAL pulls in com.microsoft.device.display:display-mask, which was only ever
  // published to jcenter and is no longer available anywhere. The only class
  // that uses it is DualScreenActivity, which is for foldable devices.
  implementation('com.microsoft.identity.client:msal:2.2.3') {
    exclude group: 'com.microsoft.device.display', module: 'display-mask'
  }
}
`

module.exports = function withMsalGradle(config) {
  return withDangerousMod(config, [
    'android',
    async (config) => {
      const packageJson = require.resolve('react-native-msal/package.json', {
        paths: [config.modRequest.projectRoot],
      })
      const buildGradle = path.join(path.dirname(packageJson), 'android', 'build.gradle')

      if (fs.existsSync(buildGradle)) {
        fs.writeFileSync(buildGradle, BUILD_GRADLE, 'utf8')
        console.log(`[withMsalGradle] rewrote ${buildGradle}`)
      }

      return config
    },
  ])
}
