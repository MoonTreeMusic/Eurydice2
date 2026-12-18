import * as DocumentPicker from 'expo-document-picker'

/**
 * The audio files a person picks.
 *
 * The desktop opens a directory and sends every file in it. A phone opens a
 * picker and hands back one file at a time, which is what the API's upload
 * endpoint expects anyway: one request per file.
 *
 * @returns {Promise<{ name: string, uri: string }[]>}
 */
export async function pickAudioFiles() {
  const result = await DocumentPicker.getDocumentAsync({
    multiple: true,
    copyToCacheDirectory: true,
    type: 'audio/*',
  })

  if (result.canceled) {
    return []
  }

  return result.assets.map((asset) => ({ name: asset.name, uri: asset.uri }))
}
