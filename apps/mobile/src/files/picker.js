import { File } from 'expo-file-system'
import * as DocumentPicker from 'expo-document-picker'

/**
 * The audio files a person picks.
 *
 * The desktop opens a directory and sends every file in it. A phone opens a
 * picker and hands back one file at a time, which is what the API's upload
 * endpoint expects anyway: one request per file.
 *
 * The bytes are read here, because the phone's fetch will only send a
 * string, a `Blob` or the bytes themselves, and the picker hands back
 * nothing but a place the file lives.
 *
 * @returns {Promise<{ name: string, body: Uint8Array }[]>}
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

  const files = []

  for (const asset of result.assets) {
    const file = new File(asset.uri)
    files.push({
      name: asset.name ?? file.name,
      body: new Uint8Array(await file.arrayBuffer()),
    })
  }

  return files
}
