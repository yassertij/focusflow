import path from 'node:path'
import { BrowserWindow, Menu, screen, type MenuItemConstructorOptions } from 'electron'
import { formatClock, PHASE_LABEL, remainingMs } from '@shared/timer'
import type { AudioState, SessionSnapshot, Settings, WidgetMode, WidgetState } from '@shared/types'

/**
 * The floating widget: one frameless, transparent, always-on-top window that is
 * either a 60 px icon (compact) or the full widget (expanded). The native window
 * is really resized between the two; the icon's screen position is the anchor,
 * so the widget opens from the icon and closes back onto it without drifting.
 */

/** Icon diameter + room for its glow. The window is exactly this in compact mode. */
export const COMPACT_SIZE = 76
export const EXPANDED_WIDTH = 600
const DEFAULT_EXPANDED_HEIGHT = 204
const TIP_W = 210
const TIP_H = 92

export interface WidgetDeps {
  preload: string
  isDev: boolean
  rendererUrl: string | undefined
  rendererFile: string
  settings: () => Settings
  saveSettings: (patch: Partial<Settings>) => void
  snapshot: () => SessionSnapshot
  audio: () => AudioState
  isQuitting: () => boolean
  menu: {
    startOrPause: () => void
    toggleMute: () => void
    openSoundSettings: () => void
    toggleSpotify: () => void
    openAppSettings: () => void
    quit: () => void
  }
  onVisibilityChanged: () => void
}

export class WidgetController {
  win: BrowserWindow | null = null
  private tip: BrowserWindow | null = null
  private tipTimer: NodeJS.Timeout | null = null
  private mode: WidgetMode
  private expandedHeight = DEFAULT_EXPANDED_HEIGHT
  /** Shown by hand (shortcut, tray, menu): stays even without a session. */
  private pinned = false
  private drag: { cursor: Electron.Point; win: Electron.Point; moved: boolean } | null = null
  private userHidden = false
  private wasActive = false
  /** Moves caused by our own setBounds must not be saved as the user's position. */
  private programmaticUntil = 0

  private setBounds(b: Electron.Rectangle) {
    if (!this.win || this.win.isDestroyed()) return
    this.programmaticUntil = Date.now() + 600
    this.win.setBounds(b)
  }

  constructor(private readonly d: WidgetDeps) {
    this.mode = d.settings().widgetMode
  }

  // ── geometry ──────────────────────────────────────────────────────────

  /** Top-left of the compact icon, kept on a connected display. */
  private anchor(): Electron.Point {
    const saved = this.d.settings().miniPosition
    if (saved) {
      const wa = screen.getDisplayMatching({ ...saved, width: COMPACT_SIZE, height: COMPACT_SIZE }).workArea
      const visible = saved.x + COMPACT_SIZE / 2 >= wa.x && saved.x + COMPACT_SIZE / 2 <= wa.x + wa.width && saved.y + COMPACT_SIZE / 2 >= wa.y && saved.y + COMPACT_SIZE / 2 <= wa.y + wa.height
      if (visible) return saved
    }
    const wa = screen.getPrimaryDisplay().workArea
    return { x: wa.x + wa.width - COMPACT_SIZE - 16, y: wa.y + wa.height - COMPACT_SIZE - 16 }
  }

  /** Expanded bounds: open from the icon, shifted only as much as needed to stay on screen. */
  private expandedBounds(): Electron.Rectangle {
    const a = this.anchor()
    const wa = screen.getDisplayMatching({ ...a, width: COMPACT_SIZE, height: COMPACT_SIZE }).workArea
    const width = Math.min(EXPANDED_WIDTH, wa.width)
    const height = Math.min(this.expandedHeight, wa.height)
    // Open from the icon's corner: rightwards/downwards when there's room,
    // otherwise leftwards/upwards so the widget still touches the icon.
    const fitsRight = a.x + width <= wa.x + wa.width
    const fitsDown = a.y + height <= wa.y + wa.height
    const cx = fitsRight ? a.x : a.x + COMPACT_SIZE - width
    const cy = fitsDown ? a.y : a.y + COMPACT_SIZE - height
    const x = Math.min(Math.max(cx, wa.x), wa.x + wa.width - width)
    const y = Math.min(Math.max(cy, wa.y), wa.y + wa.height - height)
    return { x, y, width, height }
  }

  private boundsFor(mode: WidgetMode): Electron.Rectangle {
    return mode === 'compact' ? { ...this.anchor(), width: COMPACT_SIZE, height: COMPACT_SIZE } : this.expandedBounds()
  }

  // ── window lifecycle ──────────────────────────────────────────────────

  private create() {
    const win = new BrowserWindow({
      ...this.boundsFor(this.mode),
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      hasShadow: false,
      thickFrame: false,
      title: 'FocusFlow timer',
      webPreferences: { preload: this.d.preload, contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, spellcheck: false }
    })
    // Above normal windows, below system UI; independent of the taskbar.
    win.setAlwaysOnTop(true, 'floating')
    win.setVisibleOnAllWorkspaces(true)
    win.on('page-title-updated', (e) => e.preventDefault())
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    win.on('close', (e) => {
      if (this.d.isQuitting()) return
      e.preventDefault()
      this.hide()
    })
    win.on('closed', () => {
      this.win = null
    })
    // The expanded header is a native drag region: remember where it was dropped.
    let movedTimer: NodeJS.Timeout | null = null
    win.on('moved', () => {
      if (this.drag || this.mode !== 'expanded' || Date.now() < this.programmaticUntil) return
      if (movedTimer) clearTimeout(movedTimer)
      movedTimer = setTimeout(() => {
        if (!this.win || this.win.isDestroyed()) return
        const [x, y] = this.win.getPosition()
        this.d.saveSettings({ miniPosition: { x: x!, y: y! } })
      }, 300)
    })
    // Display changes (unplugged monitor, DPI change) — snap back on screen.
    const reposition = () => this.setBounds(this.boundsFor(this.mode))
    screen.on('display-removed', reposition)
    screen.on('display-metrics-changed', reposition)
    win.once('closed', () => {
      screen.off('display-removed', reposition)
      screen.off('display-metrics-changed', reposition)
    })
    if (this.d.isDev && this.d.rendererUrl) void win.loadURL(`${this.d.rendererUrl}#mini`)
    else void win.loadFile(this.d.rendererFile, { hash: 'mini' })
    this.win = win
    return win
  }

  isVisible() {
    return !!this.win && !this.win.isDestroyed() && this.win.isVisible()
  }

  getMode() {
    return this.mode
  }

  show() {
    const win = this.win ?? this.create()
    const reveal = () => {
      if (!win.isVisible()) win.showInactive() // never steal focus from the user's work
    }
    if (win.webContents.isLoading()) win.webContents.once('did-finish-load', reveal)
    else reveal()
    this.d.onVisibilityChanged()
  }

  hide() {
    this.pinned = false
    this.userHidden = true
    this.hideTip()
    this.win?.hide()
    this.d.onVisibilityChanged()
  }

  toggleVisible(): boolean {
    if (this.isVisible()) this.hide()
    else {
      this.pinned = true
      this.userHidden = false
      this.show()
    }
    return this.isVisible()
  }

  /**
   * The icon stays on the desktop while the "floating widget" setting is on,
   * unless the user hid it; starting a new session brings it back.
   */
  sync() {
    const active = !!this.d.snapshot().active
    if (active && !this.wasActive) this.userHidden = false
    this.wasActive = active
    const want = this.d.settings().floatingTimer && !this.userHidden
    if (want || this.pinned) {
      if (!this.isVisible()) this.show()
    } else if (this.isVisible()) {
      this.hideTip()
      this.win?.hide()
      this.d.onVisibilityChanged()
    }
  }

  /** Where the icon's centre sits inside the window — the origin of the open/close animation. */
  private state(): WidgetState {
    const a = this.anchor()
    const b = this.win && !this.win.isDestroyed() ? this.win.getBounds() : this.boundsFor(this.mode)
    return { mode: this.mode, originX: a.x - b.x + COMPACT_SIZE / 2, originY: a.y - b.y + COMPACT_SIZE / 2 }
  }

  getState(): WidgetState {
    return this.state()
  }

  setMode(mode: WidgetMode): WidgetState {
    this.mode = mode
    this.hideTip()
    this.setBounds(this.boundsFor(mode))
    if (this.d.settings().widgetMode !== mode) this.d.saveSettings({ widgetMode: mode })
    const st = this.state()
    this.win?.webContents.send('widget:mode', st)
    return st
  }

  toggleMode() {
    if (!this.isVisible()) {
      this.pinned = true
      this.setMode('expanded')
      this.show()
    } else this.setMode(this.mode === 'compact' ? 'expanded' : 'compact')
  }

  setExpandedHeight(h: number) {
    this.expandedHeight = h
    if (this.mode === 'expanded' && this.win && !this.win.isDestroyed()) {
      const b = this.expandedBounds()
      const cur = this.win.getBounds()
      if (cur.height !== b.height || cur.x !== b.x || cur.y !== b.y) this.setBounds(b)
    }
  }

  // ── drag (manual, so a click on the icon still works) ──────────────────

  dragStart() {
    if (!this.win) return
    const [x, y] = this.win.getPosition()
    this.drag = { cursor: screen.getCursorScreenPoint(), win: { x: x!, y: y! }, moved: false }
    this.hideTip()
  }

  dragMove() {
    if (!this.drag || !this.win) return
    const c = screen.getCursorScreenPoint()
    const dx = c.x - this.drag.cursor.x
    const dy = c.y - this.drag.cursor.y
    if (!this.drag.moved && Math.abs(dx) + Math.abs(dy) < 4) return
    this.drag.moved = true
    const b = this.win.getBounds()
    this.win.setBounds({ x: this.drag.win.x + dx, y: this.drag.win.y + dy, width: b.width, height: b.height })
  }

  /** Returns whether the pointer actually moved (a drag) or not (a click). */
  dragEnd(): boolean {
    const moved = !!this.drag?.moved
    this.drag = null
    if (moved && this.win) {
      const [x, y] = this.win.getPosition()
      // Keep the icon on screen and remember it as the new anchor.
      const wa = screen.getDisplayNearestPoint({ x: x!, y: y! }).workArea
      const nx = Math.min(Math.max(x!, wa.x), wa.x + wa.width - COMPACT_SIZE)
      const ny = Math.min(Math.max(y!, wa.y), wa.y + wa.height - COMPACT_SIZE)
      this.d.saveSettings({ miniPosition: { x: nx, y: ny } })
      if (this.mode === 'compact' && (nx !== x || ny !== y)) this.win.setPosition(nx, ny)
      if (this.mode === 'expanded') this.setBounds(this.expandedBounds())
    }
    return moved
  }

  // ── context menu ──────────────────────────────────────────────────────

  popupMenu() {
    if (!this.win) return
    this.hideTip()
    const snap = this.d.snapshot()
    const running = snap.active?.timer.status === 'running'
    const audio = this.d.audio()
    const s = this.d.settings()
    const m = this.d.menu
    const items: MenuItemConstructorOptions[] = [
      { label: this.mode === 'expanded' ? 'Réduire en icône' : 'Afficher le widget', click: () => this.toggleMode() },
      { label: 'Masquer', click: () => this.hide() },
      { type: 'separator' },
      { label: snap.active ? (running ? 'Mettre en pause le timer' : 'Reprendre le timer') : 'Démarrer le timer', click: m.startOrPause },
      { label: audio.muted ? 'Activer le son' : 'Couper le son', enabled: audio.available, click: m.toggleMute },
      { label: 'Réglages du volume…', click: m.openSoundSettings },
      { label: 'Commandes Spotify', type: 'checkbox', checked: s.widgetShowSpotify, click: m.toggleSpotify },
      { type: 'separator' },
      { label: "Paramètres de l'application", click: m.openAppSettings },
      { label: 'Quitter FocusFlow', click: m.quit }
    ]
    Menu.buildFromTemplate(items).popup({ window: this.win })
  }

  // ── hover tooltip (its own tiny click-through window, outside the icon) ──

  private tipHtml(): string {
    const snap = this.d.snapshot()
    const a = snap.active
    const audio = this.d.audio()
    const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
    const time = a ? formatClock(remainingMs(a.timer, Date.now())) : '--:--'
    const state = a ? `${PHASE_LABEL[a.timer.phase]} · ${a.timer.status === 'running' ? 'en cours' : 'en pause'}` : 'Aucune session'
    const vol = audio.available ? (audio.muted ? 'Son coupé' : `Volume ${audio.volume} %`) : 'Volume indisponible'
    return `<div class="t">${esc(time)}</div><div class="s">${esc(state)}</div><div class="v">${esc(vol)}</div>`
  }

  showTip() {
    if (!this.win || this.mode !== 'compact' || this.drag) return
    const b = this.win.getBounds()
    const wa = screen.getDisplayMatching(b).workArea
    const left = b.x - TIP_W - 4 >= wa.x
    const x = left ? b.x - TIP_W + 2 : b.x + b.width - 2
    const y = Math.min(Math.max(b.y + (b.height - TIP_H) / 2, wa.y), wa.y + wa.height - TIP_H)
    if (!this.tip || this.tip.isDestroyed()) {
      this.tip = new BrowserWindow({
        width: TIP_W,
        height: TIP_H,
        show: false,
        frame: false,
        transparent: true,
        backgroundColor: '#00000000',
        resizable: false,
        focusable: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        hasShadow: false,
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
      })
      this.tip.setAlwaysOnTop(true, 'floating')
      this.tip.setIgnoreMouseEvents(true)
      const css = `html,body{margin:0;background:transparent;overflow:hidden;font-family:'Segoe UI Variable Text','Segoe UI',sans-serif;-webkit-user-select:none}
        .c{position:absolute;inset:6px;border-radius:16px;background:rgba(17,17,22,.96);border:1px solid #3a3a46;box-shadow:0 8px 24px -8px rgba(0,0,0,.6);padding:10px 14px;color:#f5f5f7;opacity:0;transform:scale(.96);transition:opacity .14s,transform .14s}
        .c.on{opacity:1;transform:scale(1)} .t{font-size:22px;font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:-.02em}
        .s{font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#16c75a;margin-top:2px} .v{font-size:12px;color:#a1a1aa;margin-top:3px}`
      void this.tip.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>${css}</style><div class="c" id="c"></div>`)}`)
    }
    const tip = this.tip
    tip.setBounds({ x: Math.round(x), y: Math.round(y), width: TIP_W, height: TIP_H })
    const render = () => {
      if (tip.isDestroyed()) return
      void tip.webContents.executeJavaScript(`(()=>{const c=document.getElementById('c');c.innerHTML=${JSON.stringify(this.tipHtml())};c.classList.add('on')})()`).catch(() => undefined)
    }
    const reveal = () => {
      render()
      tip.showInactive()
    }
    if (tip.webContents.isLoading()) tip.webContents.once('did-finish-load', reveal)
    else reveal()
    if (this.tipTimer) clearInterval(this.tipTimer)
    this.tipTimer = setInterval(render, 1000)
  }

  hideTip() {
    if (this.tipTimer) clearInterval(this.tipTimer)
    this.tipTimer = null
    if (this.tip && !this.tip.isDestroyed() && this.tip.isVisible()) {
      void this.tip.webContents.executeJavaScript(`document.getElementById('c').classList.remove('on')`).catch(() => undefined)
      this.tip.hide()
    }
  }

  send(channel: string, payload: unknown) {
    if (this.win && !this.win.isDestroyed()) this.win.webContents.send(channel, payload)
  }

  destroy() {
    this.hideTip()
    this.tip?.destroy()
    this.win?.destroy()
    this.tip = null
    this.win = null
  }
}

export const rendererFileFor = (dir: string) => path.join(dir, '../renderer/index.html')
