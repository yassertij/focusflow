import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  Menu,
  nativeImage,
  nativeTheme,
  Notification,
  powerMonitor,
  screen,
  session,
  shell,
  Tray
} from 'electron'
import type { EventName, EventPayloads } from '@shared/ipc'
import { formatClock, PHASE_LABEL, remainingMs } from '@shared/timer'
import type { FocusProfile, Settings } from '@shared/types'
import { Db } from './db/database'
import { BlockerEngine } from './blocker/engine'
import { createProcessSource, TaskkillEnforcer } from './blocker/windows'
import { registerIpc } from './ipc-handlers'
import { AppRepo, ProfileRepo } from './repos/profiles'
import { SessionRepo } from './repos/sessions'
import { SettingsRepo, SpotifySettingsRepo } from './repos/settings'
import { ProjectRepo, TaskRepo } from './repos/tasks'
import type { Services } from './services'
import { SessionEngine, type Notifier } from './session-engine'
import { SpotifyClient } from './spotify/client'
import { TokenStore } from './spotify/tokens'
import { MediaSession } from './media-session'
import { NativeHelper } from './native-helper'
import { SystemAudio } from './audio'
import { WidgetController } from './widget'
import { lookupCover } from './cover-lookup'

const require = createRequire(__filename)
const isDev = !app.isPackaged
const startHidden = process.argv.includes('--hidden')
const migrateOnly = process.argv.includes('--migrate-only')

app.setAppUserModelId('com.focusflow.app')
if (process.env.FOCUSFLOW_USERDATA) app.setPath('userData', path.resolve(process.env.FOCUSFLOW_USERDATA))
if (!migrateOnly && !app.requestSingleInstanceLock()) app.quit()

let win: BrowserWindow | null = null
let widget: WidgetController | null = null
let tray: Tray | null = null
let services: Services | null = null
let quitting = false
let wipeOnExit = false

function resourcePath(...p: string[]) {
  return app.isPackaged ? path.join(process.resourcesPath, ...p) : path.join(app.getAppPath(), 'resources', ...p)
}

function send<E extends EventName>(event: E, payload: EventPayloads[E]) {
  if (win && !win.isDestroyed()) win.webContents.send(event, payload)
  if (event !== 'nav') widget?.send(event, payload)
}

function selfPids(): Set<number> {
  return new Set([process.pid, ...app.getAppMetrics().map((m) => m.pid)])
}

// ── notifications ─────────────────────────────────────────────────────────
let lastBlockedNotice = 0
const notifier: Notifier = {
  notify(kind, title, body, profile: FocusProfile | null) {
    if (!services || !Notification.isSupported()) return
    const s = services.settings.get()
    if (!s.desktopNotifications || !s.notifications[kind]) return
    if (profile && !profile.notifications[kind]) return
    if (kind === 'blockedApp') {
      // Avoid a storm of toasts during a focus session.
      if (Date.now() - lastBlockedNotice < 20_000) return
      lastBlockedNotice = Date.now()
    }
    const n = new Notification({ title, body, icon: resourcePath('icon.png'), silent: kind === 'blockedApp' })
    n.on('click', () => showWindow())
    n.show()
  }
}

// ── boot ──────────────────────────────────────────────────────────────────
async function boot() {
  const userData = app.getPath('userData')
  const dbPath = path.join(userData, 'focusflow.db')
  const backupDir = path.join(userData, 'backups')
  const wasmBinary = new Uint8Array(fs.readFileSync(require.resolve('sql.js/dist/sql-wasm.wasm')))

  let db: Db
  let dbError: string | null = null
  try {
    db = await Db.open(dbPath, { wasmBinary, backupDir })
  } catch (err) {
    // Keep the app usable: run on an in-memory database and tell the user.
    dbError = `Could not open ${dbPath}: ${(err as Error).message}. FocusFlow is running on a temporary in-memory database; changes will not be saved. Restore a file from the backups folder or rename the broken database and restart.`
    db = await Db.open(null, { wasmBinary })
  }

  if (migrateOnly) {
    console.log(`FocusFlow database ready at ${dbPath} (schema v${db.userVersion()})`)
    db.close()
    app.exit(dbError ? 1 : 0)
    return
  }

  const settings = new SettingsRepo(db)
  const spotifySettings = new SpotifySettingsRepo(db)
  const blocker = new BlockerEngine(null, null)
  const spotifyConfig = () => {
    const sp = spotifySettings.get()
    return { ...sp, clientId: sp.clientId || (process.env.FOCUSFLOW_SPOTIFY_CLIENT_ID ?? '').trim() }
  }
  const spotify = new SpotifyClient(new TokenStore(path.join(userData, 'spotify-token.bin')), spotifyConfig, (url) => shell.openExternal(url))
  const repos = {
    tasks: new TaskRepo(db),
    projects: new ProjectRepo(db),
    profiles: new ProfileRepo(db),
    apps: new AppRepo(db),
    sessions: new SessionRepo(db)
  }
  const engine = new SessionEngine({
    ...repos,
    blocker,
    settings: () => settings.get(),
    notifier,
    selfPids,
    music: {
      async onFocusStart(profile) {
        const sp = spotifySettings.get()
        if (!sp.autoplay || !spotify.status().connected) return null
        const uri = profile?.playlistUri ?? sp.defaultPlaylistUri
        if (!uri) return null
        return spotify.autoplay(uri, sp.startVolume)
      },
      async onBreakStart() {
        if (spotifySettings.get().pauseOnBreak && spotify.status().connected) await spotify.pause()
      }
    }
  })
  const helper = new NativeHelper(resourcePath('ff-media.exe'))
  const media = new MediaSession(helper, { enabled: () => spotifySettings.get().onlineCovers, lookup: lookupCover })
  const audio = new SystemAudio(helper)
  services = { db, dbPath, dbError, ...repos, settings, spotifySettings, blocker, spotify, media, audio, helper, engine, selfPids }

  widget = new WidgetController({
    preload: path.join(__dirname, '../preload/index.js'),
    isDev,
    rendererUrl: process.env.ELECTRON_RENDERER_URL,
    rendererFile: path.join(__dirname, '../renderer/index.html'),
    settings: () => settings.get(),
    saveSettings: (patch) => {
      settings.update(patch)
    },
    snapshot: () => engine.snapshot(),
    audio: () => audio.current(),
    isQuitting: () => quitting,
    onVisibilityChanged: () => refreshTray(),
    menu: {
      startOrPause: () => {
        const a = engine.snapshot().active
        try {
          if (!a) quickStart(settings.get().defaultFocusMin)
          else if (a.timer.status === 'running') engine.pause()
          else engine.resume()
        } catch (e) {
          send('app:error', { title: 'Timer', message: (e as Error).message })
        }
      },
      toggleMute: () => void audio.toggleMute(),
      openSoundSettings: () => void shell.openExternal('ms-settings:sound'),
      toggleSpotify: () => applySettings(settings.update({ widgetShowSpotify: !settings.get().widgetShowSpotify })),
      openAppSettings: () => showWindow('settings'),
      quit: () => void requestQuit()
    }
  })

  engine.on('changed', (snap) => {
    send('session:changed', snap)
    refreshTray()
    widget?.sync()
  })
  audio.on('changed', (st) => send('audio:changed', st))
  engine.on('summary', (summary) => send('session:summary', summary))
  engine.on('blocked', (b) => send('blocker:blocked', b))
  engine.on('warning', (w) => send('app:error', w))
  blocker.on('status', (st) => send('blocker:changed', st))
  spotify.on('changed', (st) => send('spotify:changed', st))

  registerIpc(services, {
    onSettingsChanged: applySettings,
    relaunch,
    clearData,
    showMain: (view) => showWindow(view),
    widget: widget!,
    quickStart
  })

  engine.restore()
  engine.startTicker()
  if (spotify.status().connected) void spotify.loadProfile()

  hardenSessions()
  applySettings(settings.get(), true)
  createWindow(!(startHidden || settings.get().startMinimized))
  createTray()
  widget.sync()
  void audio.refresh()
  watchPower()
  startDeadlineWatcher()
  registerShortcuts()

  // Process scanning starts PowerShell; do it after the window is up.
  const source = await createProcessSource()
  blocker.attach(source, source ? new TaskkillEnforcer() : null)

  if (process.env.FOCUSFLOW_CAPTURE && process.env.FOCUSFLOW_USERDATA && win) {
    const { runCapture } = await import('./dev-capture')
    await runCapture(win, services, process.env.FOCUSFLOW_CAPTURE, (e, p) => send(e, p), widget ?? undefined)
    quitting = true
    app.quit()
  }
}

function hardenSessions() {
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false))
  session.defaultSession.setPermissionCheckHandler(() => false)
}

/** Start a focus session from the widget/menu with the user's defaults (no wizard). */
function quickStart(minutes: number) {
  if (!services) throw new Error('Not ready')
  const s = services.settings.get()
  const task = services.tasks.list().find((t) => t.status === 'in_progress') ?? null
  const profileId = s.defaultProfileId ?? services.profiles.list()[0]?.id ?? null
  return services.engine.start({ taskId: task?.id ?? null, minutes, profileId, music: true })
}

let registeredWidgetShortcut: string | null = null
function registerWidgetShortcut(accel: string) {
  if (registeredWidgetShortcut === accel) return
  if (registeredWidgetShortcut) globalShortcut.unregister(registeredWidgetShortcut)
  registeredWidgetShortcut = null
  if (!accel) return
  let ok = false
  try {
    ok = globalShortcut.register(accel, () => widget?.toggleVisible())
  } catch {
    ok = false
  }
  if (ok) registeredWidgetShortcut = accel
  else send('app:error', { title: 'Raccourci indisponible', message: `${accel} est déjà utilisé par une autre application ou n'est pas valide.` })
}

function applySettings(s: Settings, initial = false) {
  nativeTheme.themeSource = s.theme
  registerWidgetShortcut(s.widgetShortcut)
  if (!initial) widget?.sync()
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: s.launchAtStartup, args: ['--hidden'] })
  updateTitleBar()
  if (!initial) send('settings:changed', s)
}

function updateTitleBar() {
  if (!win || win.isDestroyed()) return
  const dark = nativeTheme.shouldUseDarkColors
  try {
    win.setTitleBarOverlay({ color: dark ? '#0B0B0F' : '#F6F6F8', symbolColor: dark ? '#A1A1AA' : '#52525B', height: 44 })
  } catch {
    /* not supported on this platform */
  }
}

// ── window ────────────────────────────────────────────────────────────────
function createWindow(show: boolean) {
  const dark = nativeTheme.shouldUseDarkColors
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 980,
    minHeight: 640,
    show: false,
    title: 'FocusFlow',
    backgroundColor: dark ? '#0B0B0F' : '#F6F6F8',
    icon: resourcePath('icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: dark ? '#0B0B0F' : '#F6F6F8', symbolColor: dark ? '#A1A1AA' : '#52525B', height: 44 },
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      backgroundThrottling: false,
      spellcheck: false
    }
  })

  win.once('ready-to-show', () => {
    if (show) win?.show()
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e, url) => {
    const allowed = process.env.ELECTRON_RENDERER_URL && url.startsWith(process.env.ELECTRON_RENDERER_URL)
    if (!allowed) e.preventDefault()
  })
  win.on('close', (e) => {
    if (quitting) return
    if (services?.settings.get().minimizeToTray) {
      e.preventDefault()
      win?.hide()
      return
    }
    e.preventDefault()
    void requestQuit()
  })
  win.on('closed', () => {
    win = null
  })

  if (isDev && process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadFile(path.join(__dirname, '../renderer/index.html'))
}

function showWindow(view?: string) {
  if (!win) createWindow(true)
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
  if (view) send('nav', view)
}

// ── tray ──────────────────────────────────────────────────────────────────
function createTray() {
  const img = nativeImage.createFromPath(resourcePath('tray.png'))
  tray = new Tray(img.isEmpty() ? nativeImage.createFromPath(resourcePath('icon.png')).resize({ width: 16, height: 16 }) : img)
  tray.setToolTip('FocusFlow')
  tray.on('click', () => showWindow())
  refreshTray()
  setInterval(refreshTooltip, 1000)
}

function refreshTooltip() {
  if (!tray || !services) return
  const a = services.engine.snapshot().active
  if (!a) return tray.setToolTip('FocusFlow — no active session')
  const left = formatClock(remainingMs(a.timer, Date.now()))
  tray.setToolTip(`FocusFlow — ${PHASE_LABEL[a.timer.phase]} ${left}${a.timer.status === 'paused' ? ' (paused)' : ''}`)
}

function refreshTray() {
  if (!tray || !services) return
  const snap = services.engine.snapshot()
  const a = snap.active
  const engine = services.engine
  const items: Electron.MenuItemConstructorOptions[] = [
    { label: 'Open FocusFlow', click: () => showWindow() },
    { type: 'separator' },
    a
      ? { label: `${PHASE_LABEL[a.timer.phase]} · ${formatClock(snap.remainingMs)} left${a.timer.status === 'paused' ? ' (paused)' : ''}`, enabled: false }
      : { label: 'No active session', enabled: false },
    { label: 'Start focus session…', enabled: !a, click: () => showWindow('focus:setup') },
    a?.timer.status === 'running'
      ? { label: 'Pause session', click: () => engine.pause() }
      : { label: 'Resume session', enabled: a?.timer.status === 'paused', click: () => engine.resume() },
    {
      label: 'Stop session…',
      enabled: !!a,
      click: async () => {
        const r = await dialog.showMessageBox({
          type: 'question',
          buttons: ['Stop session', 'Keep going'],
          defaultId: 1,
          cancelId: 1,
          title: 'Stop session',
          message: 'Stop the current session early?',
          detail: 'Time so far is saved and the session is recorded as interrupted.'
        })
        if (r.response === 0 && services?.engine.hasActive()) engine.stop()
      }
    },
    { type: 'separator' },
    { label: 'Widget flottant', type: 'checkbox', checked: !!widget?.isVisible(), click: () => widget?.toggleVisible() },
    { type: 'separator' },
    { label: 'Exit FocusFlow', click: () => void requestQuit() }
  ]
  tray.setContextMenu(Menu.buildFromTemplate(items))
  refreshTooltip()
}

// ── power, deadlines, shortcuts ───────────────────────────────────────────
function watchPower() {
  powerMonitor.on('suspend', () => services?.engine.onSuspend())
  powerMonitor.on('lock-screen', () => undefined)
  powerMonitor.on('resume', () => services?.engine.onResume())
  powerMonitor.on('shutdown', () => {
    quitting = true
    shutdownServices()
  })
  nativeTheme.on('updated', () => updateTitleBar())
}

function startDeadlineWatcher() {
  const notified = new Set<string>()
  const check = () => {
    if (!services) return
    for (const t of services.tasks.dueSoon(Date.now(), 60 * 60_000)) {
      const key = `${t.id}:${t.deadline}`
      if (notified.has(key)) continue
      notified.add(key)
      const s = services.settings.get()
      if (!s.desktopNotifications || !s.notifications.deadline || !Notification.isSupported()) continue
      const mins = Math.max(1, Math.round(((t.deadline ?? 0) - Date.now()) / 60000))
      const n = new Notification({ title: 'Deadline approaching', body: `${t.title} is due in ${mins} min.`, icon: resourcePath('icon.png') })
      n.on('click', () => showWindow('tasks'))
      n.show()
    }
  }
  setTimeout(check, 10_000)
  setInterval(check, 5 * 60_000)
}

function registerShortcuts() {
  // Emergency override: always reachable even if the window is hidden.
  globalShortcut.register('CommandOrControl+Alt+Shift+O', () => {
    if (services?.engine.snapshot().active?.timer.status === 'running') {
      try {
        services.engine.emergencyOverride()
        notifier.notify('blockedApp', 'Emergency override', 'App restrictions are lifted temporarily.', null)
      } catch {
        /* no session */
      }
    }
  })
}

// ── quit / relaunch / wipe ────────────────────────────────────────────────
async function requestQuit() {
  if (services?.engine.hasActive()) {
    const a = services.engine.snapshot().active!
    const r = await dialog.showMessageBox(win && win.isVisible() ? win : (undefined as unknown as BrowserWindow), {
      type: 'question',
      buttons: ['Pause and exit', 'Cancel'],
      defaultId: 0,
      cancelId: 1,
      title: 'Exit FocusFlow',
      message: `A ${PHASE_LABEL[a.timer.phase].toLowerCase()} session is in progress.`,
      detail: 'FocusFlow will pause it, lift all app restrictions and offer to resume next time you open the app.'
    })
    if (r.response !== 0) return
  }
  quitting = true
  app.quit()
}

function shutdownServices() {
  if (!services) return
  services.engine.shutdown()
  services.blocker.dispose()
  services.helper.dispose()
  widget?.destroy()
  if (!wipeOnExit) services.db.close()
  services = null
}

function relaunch() {
  quitting = true
  app.relaunch()
  app.quit()
}

function clearData() {
  if (!services) return
  services.engine.shutdown()
  services.db.flush()
  services.db.backup(path.join(app.getPath('userData'), 'backups'), 'before-clear')
  services.spotify.disconnect()
  wipeOnExit = true
  const dbPath = services.dbPath
  shutdownServices()
  fs.rmSync(dbPath, { force: true })
  quitting = true
  app.relaunch()
  app.exit(0)
}

app.on('second-instance', () => showWindow())
app.on('before-quit', () => {
  quitting = true
  globalShortcut.unregisterAll()
  shutdownServices()
})
app.on('window-all-closed', () => {
  /* stay in the tray */
})

process.on('uncaughtException', (err) => {
  console.error(err)
  send('app:error', { title: 'Unexpected error', message: err.message })
})

app.whenReady().then(boot).catch((err: Error) => {
  dialog.showErrorBox('FocusFlow failed to start', `${err.message}\n\nSee README → Troubleshooting.`)
  app.exit(1)
})
