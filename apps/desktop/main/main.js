import { app, BrowserWindow } from 'electron'
import { fileURLToPath } from 'url'
import path from 'path'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged

// The window's icon. Electron's own is an atom, so an app without one wears
// Electron's logo. The same file is what electron-builder picks up for the
// packaged application.
const iconPath = path.join(__dirname, '../build/icon.png')

let mainWindow

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 600,
    minWidth: 600,
    minHeight: 400,
    backgroundColor: '#0f0f0f',
    titleBarStyle: 'hiddenInset',
    icon: iconPath,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  })

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173')
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))
  }
}

/**
 * One instance at a time.
 *
 * Two instances share one profile directory, and Chromium keeps its cache
 * directories open while it runs. Windows refuses to rename a directory that
 * has an open handle inside it, so the second instance cannot create its disk
 * cache or its shader cache, and Chromium logs "Unable to move the cache" and
 * "Gpu Cache Creation failed". Two windows over one library is the smaller
 * problem.
 *
 * A second launch focuses the window that is already open.
 */
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(() => {
    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
