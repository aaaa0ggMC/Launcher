import { app, shell, BrowserWindow, protocol, ipcMain } from 'electron'
import { join } from 'path'
import icon from '../../resources/icon.png?asset'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { registerIpc } from './process/ipc'
import { unregisterAllGlobalShortcuts } from './process/global-shortcuts'
import { initPrivacyConsent } from './process/privacy-consent'
import { initAgentServices, handleSecondInstanceArgv } from './process/agent'
import { allAgentViewContents, destroyAllAgentViews } from './process/agent/views'
import { registerIconProtocol } from './process/icon-protocol'
import { registerAudioProtocol } from './process/audio-protocol'
import { loadExternalAbilities } from './process/ability-loader'
import { registerAbilityCommands } from './process/abilities-loader'
import { setBroadcast } from './process/broadcast'
import { runStartupHooks } from './process/startup'
import {
  setBackgroundBroadcast,
  shutdownBackgroundTasks,
  runningTaskCount
} from './process/background-tasks'
import {
  setMainWindow,
  setWindowBroadcast,
  closeAllChildren,
  startWindowDebug
} from './process/windows'
import { readJson } from './process/util'
import { CONFIG_JSON } from './process/paths'
import { setLogBroadcast, log } from './process/logger'
import { initWebHost, pushWebEvent, shutdownWebHost } from './process/web-host'
import { releaseHostLock } from '../headless/host-lock'

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'cockpit-icon',
    // NOTE: must NOT be `standard: true`. With a standard scheme, the encoded
    // absolute path (`cockpit-icon://%2Fhome%2F...`) puts `%2F` in the URL
    // authority, which Chromium rejects → no request ever reaches the handler.
    // As a non-standard (opaque) scheme the whole URL is passed through as-is.
    privileges: { secure: true, supportFetchAPI: true, stream: true, corsEnabled: true }
  },
  {
    scheme: 'cockpit-audio',
    // `corsEnabled` + the renderer element's `crossOrigin='anonymous'` make the
    // media origin-clean so Web Audio's MediaElementAudioSourceNode actually
    // outputs audio (a tainted element plays but routes SILENCE through the
    // graph). Responses carry `Access-Control-Allow-Origin: *`. `stream` is
    // required for the media stack.
    privileges: { secure: true, supportFetchAPI: true, stream: true, corsEnabled: true }
  },
  {
    scheme: 'cockpit-tile',
    // yarj 能力：MapLibre 经 fetch() 拉取 MBTiles 瓦片（cockpit-tile://<mapId>/<z>/<x>/<y>）。
    // supportFetchAPI 让渲染端 fetch 可用；corsEnabled + ACAO:* 保持瓦片源 origin-clean。
    // handler 由能力自身注册（src/abilities/yarj/tile-protocol.ts），此处只需声明特权。
    privileges: { secure: true, supportFetchAPI: true, stream: true, corsEnabled: true }
  },
  {
    scheme: 'yaya-asset',
    // YAYA 会话资产（附件 / 工具截图）：yaya-asset://<会话>/<文件>，界面 <img> 直接加载、可懒加载。
    // handler 由能力注册（src/abilities/yaya/services/asset-protocol.ts）。
    privileges: { secure: true, supportFetchAPI: true, stream: true, corsEnabled: true }
  }
])

app.commandLine.appendSwitch('js-flags', '--max-old-space-size=8192')
// SharedArrayBuffer without cross-origin isolation: the gameboy ability's mGBA
// wasm core runs on pthreads. COOP/COEP headers would also work, but
// `require-corp` would block other abilities' cross-origin images / protocols.
// Wayland 下全局快捷键只能走 xdg-desktop-portal 的 GlobalShortcuts（KDE Plasma 6 支持）。
app.commandLine.appendSwitch(
  'enable-features',
  process.platform === 'linux' && process.env.WAYLAND_DISPLAY
    ? 'SharedArrayBuffer,GlobalShortcutsPortal'
    : 'SharedArrayBuffer'
)

let mainWindow: BrowserWindow | null = null
// Once the user has confirmed quitting (or confirmed via the renderer), the
// next close request is allowed to proceed without re-prompting.
let quitApproved = false

// Capture main-process crashes (uncaught exceptions / rejections) into the log
// pipeline instead of dying silently — an unhandled `ERR_STREAM_WRITE_AFTER_END`
// and friends otherwise terminate Electron with no trace in logs/.
process.on('uncaughtException', (err) => {
  log.error('uncaughtException', { error: err?.stack ?? String(err) })
})
process.on('unhandledRejection', (reason) => {
  log.error('unhandledRejection', {
    error: reason instanceof Error ? (reason.stack ?? reason.message) : String(reason)
  })
})

function broadcast(channel: string, ...args: unknown[]): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send(channel, ...args)
  }
  // agent 视图（WebContentsView）不在 getAllWindows 里，要显式广播（主题 / 配置 / 会话变化等）
  for (const wc of allAgentViewContents()) wc.send(channel, ...args)
  // 内嵌网页服务的浏览器客户端（没开 / 没连接时立即返回）
  pushWebEvent(channel, ...args)
}

async function createWindow(): Promise<void> {
  const cfg = await readJson<{
    window?: {
      width?: number
      height?: number
      frameless?: boolean
      rounded?: boolean
      fuseAlpha?: number
    }
  }>(CONFIG_JSON)
  const { width = 1280, height = 800 } = cfg?.window ?? {}
  // Frameless + rounded corners are config options (settings → 显示) applied on
  // next launch. rounded needs a transparent window so the CSS border-radius
  // corners reveal the desktop behind them (like Konsole on Wayland/KDE).
  // A sub-100% fuse alpha or an image background also makes the window
  // translucent, so transparency must be on for those too.
  const frameless = cfg?.window?.frameless !== false
  const rounded = frameless && cfg?.window?.rounded !== false
  const fuseAlpha = Number(cfg?.window?.fuseAlpha ?? 1)
  const translucent = fuseAlpha < 1
  const transparent = frameless && (rounded || translucent)

  mainWindow = new BrowserWindow({
    width,
    height,
    show: false,
    icon,
    frame: !frameless,
    transparent,
    backgroundColor: transparent ? '#00000000' : '#121212',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      // The built-in web player (aidj) starts `<audio>` + resumes its
      // AudioContext on main-process-driven commands (CLI send, media keys),
      // which carry no renderer user gesture — allow it app-wide in this window.
      autoplayPolicy: 'no-user-gesture-required'
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow?.show())

  // If background tasks are still running, ask the renderer before closing
  // (the user may want to keep the window open / be warned that tasks die).
  // The renderer replies via `window:confirm-close`, which sets quitApproved.
  mainWindow.on('close', (e) => {
    if (quitApproved) return
    const n = runningTaskCount()
    if (n > 0) {
      e.preventDefault()
      broadcast('cockpit:confirm-quit', n)
    }
  })

  mainWindow.on('maximize', () => broadcast('cockpit:window-maximized', true))
  mainWindow.on('unmaximize', () => broadcast('cockpit:window-maximized', false))
  // Child windows live and die with the main shell.
  mainWindow.on('closed', () => {
    closeAllChildren()
    destroyAllAgentViews()
  })
  setMainWindow(mainWindow)

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// Single instance: second launch focuses the existing window (unless shadow/multi-instance).
const allowMultiInstance = process.env['COCKPIT_NO_SINGLE_INSTANCE'] === '1'
if (allowMultiInstance) {
  app.setPath('userData', `${app.getPath('userData')}-shadow`)
}
const gotLock = allowMultiInstance ? true : app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', (_e, argv) => {
    // `cockpit --with-mcp` on a running instance → enable it here (this run only)
    handleSecondInstanceArgv(argv)
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(async () => {
    electronApp.setAppUserModelId('com.aaaa0ggmc.linux-cockpit')

    app.on('browser-window-created', (_, window) => {
      optimizer.watchWindowShortcuts(window)
    })

    registerIconProtocol()
    registerAudioProtocol()
    // The shell owns the window broadcast; framework modules and abilities pull
    // it via the broadcast hub (setBroadcast/getBroadcast).
    setBroadcast(broadcast)
    setLogBroadcast((entry) => broadcast('cockpit:log', entry))
    setBackgroundBroadcast((event) => broadcast('cockpit:bt', event))
    setWindowBroadcast((event) => broadcast('cockpit:windows', event))
    startWindowDebug()
    // Local secret vault (AES master key, safeStorage-wrapped when available).
    // Must run after app ready so Electron safeStorage can talk to the OS keyring.
    const { ensureVault, vaultStatus } = await import('./process/encrypt')
    ensureVault()
    log.info('secret vault', vaultStatus())
    // Register every built-in ability's commands before any IPC dispatch.
    registerAbilityCommands()
    registerIpc()
    // Privacy SDK: consent window presenter + policy from config.json (agent.privacy).
    initPrivacyConsent()
    // 内嵌网页服务（设置 → 网页服务；默认关）：浏览器 / 手机连到同一个宿主
    void initWebHost()
    // Remote / MCP (off by default; settings or --with-remote / --with-mcp for this run).
    void initAgentServices(process.argv)
    // Abilities self-start (watchers, eager bindings) via registered hooks.
    await runStartupHooks()
    // Renderer confirmed it's OK to close despite running tasks.
    ipcMain.handle('window:confirm-close', (e) => {
      // Only the main shell may authorize quitting; a child window must never
      // trigger it (its own close is sender-scoped via window:close).
      if (BrowserWindow.fromWebContents(e.sender) !== mainWindow) return
      quitApproved = true
      mainWindow?.close()
    })
    log.info('app started', {
      platform: process.platform,
      version: process.versions.electron,
      mode: is.dev ? 'dev' : 'prod'
    })

    // Load external backend abilities before showing any window.
    loadExternalAbilities().catch((e) => console.error('[cockpit] external abilities:', e))

    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}

// Ensure running background task children are killed when the app exits
// (tasks are attached to this program, not left orphaned).
app.on('will-quit', () => {
  unregisterAllGlobalShortcuts()
  shutdownBackgroundTasks()
  closeAllChildren()
  destroyAllAgentViews()
  void shutdownWebHost()
  releaseHostLock()
})
