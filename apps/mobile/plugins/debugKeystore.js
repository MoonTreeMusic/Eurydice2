const { execFileSync } = require('child_process')
const crypto = require('crypto')
const fs = require('fs')
const os = require('os')
const path = require('path')

/**
 * The debug keystore the app is signed with. Its certificate's hash is part
 * of the Android redirect URI, so both the signing config and the manifest's
 * browser activity have to be derived from it.
 */
function keystorePath() {
  return path.join(os.homedir(), '.android', 'debug.keystore')
}

function keytool() {
  const javaHome = process.env.JAVA_HOME
  const candidate = javaHome ? path.join(javaHome, 'bin', 'keytool.exe') : null

  return candidate && fs.existsSync(candidate) ? candidate : 'keytool'
}

/**
 * The base64 SHA-1 of the signing certificate, which is what the Android
 * redirect URI carries.
 */
function signatureHash() {
  const keystore = keystorePath()

  if (!fs.existsSync(keystore)) {
    throw new Error(
      `The debug keystore is missing: ${keystore}\n` +
        'Create it with:\n' +
        `  keytool -genkeypair -v -storetype PKCS12 -keystore ${keystore} ` +
        '-alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 ' +
        '-storepass android -keypass android -dname "CN=Android Debug,O=Android,C=US"'
    )
  }

  const certificate = path.join(os.tmpdir(), 'eurydice-debug-certificate.der')

  try {
    execFileSync(
      keytool(),
      [
        '-exportcert',
        '-alias',
        'androiddebugkey',
        '-keystore',
        keystore,
        '-storepass',
        'android',
        '-file',
        certificate,
      ],
      { stdio: 'ignore' }
    )

    return crypto.createHash('sha1').update(fs.readFileSync(certificate)).digest('base64')
  } finally {
    fs.rmSync(certificate, { force: true })
  }
}

module.exports = { keystorePath, signatureHash }
