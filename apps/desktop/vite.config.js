import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import electron from 'vite-plugin-electron'
import renderer from 'vite-plugin-electron-renderer'

export default defineConfig({
  plugins: [
    react(),
    electron([
      {
        entry: 'main/main.js',
        vite: {
          build: {
            outDir: 'dist-electron',
          },
        },
      },
    ]),
    renderer(),
  ],
  resolve: {
    alias: {
      // The shared components are written in React Native. On the web they
      // render through React Native Web, which is the same components over
      // the DOM.
      'react-native': 'react-native-web',
    },
  },
  // The environment file lives at the root of the repository, next to the
  // other clients' configuration.
  envDir: '../..',
  server: {
    fs: {
      // The shared packages live outside this app's directory.
      allow: ['../..'],
    },
  },
})
