import { describe, it, expect, vi, beforeEach } from 'vitest'

const { app, BrowserWindow } = vi.hoisted(() => {
  const app = {
    requestSingleInstanceLock: vi.fn(),
    quit: vi.fn(),
    on: vi.fn(),
    whenReady: vi.fn(),
    isPackaged: false,
  }

  const BrowserWindow = vi.fn()
  BrowserWindow.getAllWindows = vi.fn(() => [])

  return { app, BrowserWindow }
})

vi.mock('electron', () => ({ app, BrowserWindow }))

function makeWindow() {
  return {
    isMinimized: vi.fn(() => false),
    restore: vi.fn(),
    focus: vi.fn(),
    loadURL: vi.fn(),
    loadFile: vi.fn(),
  }
}

/** Loads the main process module with a fresh set of module-level state. */
async function loadMain() {
  vi.resetModules()
  await import('./main.js')
  // Let the `whenReady` promise settle so the window is created.
  await new Promise((resolve) => setTimeout(resolve, 0))
}

function handlerFor(event) {
  return app.on.mock.calls.find(([name]) => name === event)?.[1]
}

beforeEach(() => {
  vi.clearAllMocks()
  app.requestSingleInstanceLock.mockReturnValue(true)
  app.whenReady.mockReturnValue(Promise.resolve())
  BrowserWindow.mockImplementation(makeWindow)
  BrowserWindow.getAllWindows.mockReturnValue([])
})

describe('single instance', () => {
  it('quits without opening a window when another instance holds the lock', async () => {
    app.requestSingleInstanceLock.mockReturnValue(false)

    await loadMain()

    expect(app.quit).toHaveBeenCalled()
    expect(app.whenReady).not.toHaveBeenCalled()
    expect(BrowserWindow).not.toHaveBeenCalled()
  })

  it('opens a window when it holds the lock', async () => {
    await loadMain()

    expect(app.quit).not.toHaveBeenCalled()
    expect(BrowserWindow).toHaveBeenCalledTimes(1)
  })

  it('focuses the window that is already open when a second launch arrives', async () => {
    await loadMain()
    const window = BrowserWindow.mock.results[0].value

    handlerFor('second-instance')()

    expect(window.focus).toHaveBeenCalled()
  })

  it('restores a minimized window when a second launch arrives', async () => {
    await loadMain()
    const window = BrowserWindow.mock.results[0].value
    window.isMinimized.mockReturnValue(true)

    handlerFor('second-instance')()

    expect(window.restore).toHaveBeenCalled()
    expect(window.focus).toHaveBeenCalled()
  })
})
