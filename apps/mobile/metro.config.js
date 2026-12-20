const { getDefaultConfig } = require('expo/metro-config')
const path = require('path')

const projectRoot = __dirname
const workspaceRoot = path.resolve(projectRoot, '../..')

const config = getDefaultConfig(projectRoot)

// The shared packages live outside the app's directory. Without this Metro
// cannot watch them, and fails the bundle with:
//
//     Failed to get the SHA-1 for: ...\packages\ui\src\index.js
//
// which the app shows as a development server error.
config.watchFolders = [workspaceRoot]

config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
]

module.exports = config
