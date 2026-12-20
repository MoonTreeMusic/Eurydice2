# Eurydice

A desktop and mobile music player that helps humans listen to their music on their terms, wherever they are

## Setup

```bash
npm install
```

## Run

```bash
npm start
```

This starts the Vite dev server and Electron together. `npm run dev` is an alias.

## Test

```bash
npm test
```

## Build (production)

```bash
npm run build
```

## The phone app

The phone app is an Expo app in `apps/mobile`. It talks to the test API in Azure.

There is a signed test APK in the [v0.1.1 release](https://github.com/MoonTreeMusic/Eurydice2/releases/tag/v0.1.1) so it can be tried on a phone without building it:

```bash
adb install app-release.apk
```

It is signed with the debug keystore, so the Android redirect URI it registers is the one already in the app registration, and it points at the test API and the test storage account.

## Stack

- **Electron** â€” desktop shell, native file dialog
- **React** â€” UI
- **Vite** â€” build tooling
- **HTML5 Audio API** â€” playback engine (mp3, m4a, flac, wav, ogg)

## Features (v0.1)

- Open local audio files via native dialog (mp3, flac, m4a minimum)
- Play / Pause / Resume
- Seek bar with current position and duration
- Volume control with mute toggle
- Queue: load and play multiple tracks sequentially
- Error recovery on bad tracks


