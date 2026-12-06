import fs from 'node:fs'
import path from 'node:path'
import { BrowserWindow } from 'electron'
import type { Services } from './services'
import type { WidgetController } from './widget'

// Development aid: FOCUSFLOW_CAPTURE=<dir> renders every screen to PNG and quits.
// Use together with FOCUSFLOW_USERDATA=<temp dir> so real data is never touched.

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

function seed(s: Services) {
  if (s.tasks.list(true).length) return
  const now = Date.now()
  const thesis = s.projects.create('Thesis', '#8B5CF6')
  const site = s.projects.create('Portfolio site', '#06B6D4')
  const t1 = s.tasks.create({ title: 'Draft chapter 3 — methodology', priority: 'high', estimatedMin: 120, projectId: thesis.id, tags: ['writing'], plannedFor: now })
  s.tasks.create({ title: 'Refactor auth middleware', priority: 'urgent', estimatedMin: 50, projectId: site.id, tags: ['code'], deadline: now + 3 * 3_600_000, plannedFor: now })
  s.tasks.create({ title: 'Read Kahneman ch. 5', priority: 'medium', estimatedMin: 30, tags: ['reading'], plannedFor: now })
  const t4 = s.tasks.create({ title: 'Reply to supervisor feedback', priority: 'low', estimatedMin: 15, projectId: thesis.id })
  s.tasks.update(t4.id, { status: 'completed' })
  const day = 86_400_000
  for (let d = 6; d >= 0; d--) {
    for (let k = 0; k < 1 + ((d * 7) % 4); k++) {
      const start = now - d * day - (3 + k * 1.2) * 3_600_000
      const id = s.sessions.insertActive({
        timer: { phase: 'focus', status: 'running', plannedMs: 1_500_000, accumulatedMs: 0, runStartedAt: start, excludedMs: 0, startedAt: start },
        taskId: t1.id, taskTitle: t1.title, profileId: 1, profileName: 'Programming', blockingMode: 'soft', musicEnabled: false,
        cycleIndex: 0, sessionsBeforeLong: 4, overrideUntil: null, distractions: 0, lastHeartbeat: start
      })
      const done = (d + k) % 5 !== 0
      s.sessions.finalize(id, done ? 'completed' : 'interrupted', done ? 1_500_000 : 600_000, start + 1_500_000)
      if (!done) s.sessions.logDistraction({ sessionId: id, appName: 'Steam', exeName: 'steam.exe', action: 'closed', detail: 'Asked to close', occurredAt: start + 300_000 })
    }
  }
  s.tasks.recomputeActual(t1.id)
}

/** FOCUSFLOW_CAPTURE_WIDGET=1: exercise the real widget window and record bounds after every transition. */
async function captureWidget(s: Services, widget: WidgetController, dir: string) {
  const shot = async (w: BrowserWindow | undefined, name: string) => {
    if (w && !w.isDestroyed()) fs.writeFileSync(path.join(dir, `${name}.png`), (await w.webContents.capturePage()).toPNG())
  }
  const results: Record<string, unknown> = {}
  s.settings.update({ widgetMode: 'compact', miniPosition: null })
  widget.setMode('compact')
  s.engine.start({ taskId: s.tasks.list()[0]?.id ?? null, minutes: 25, profileId: 1, music: false })
  await wait(2500)
  const w = widget.win!
  results.compactBounds = w.getBounds()
  await shot(w, 'widget-compact')
  widget.showTip()
  await wait(900)
  const tip = BrowserWindow.getAllWindows().find((x) => x !== w && x.getBounds().width === 210)
  results.tipBounds = tip?.getBounds() ?? null
  await shot(tip, 'widget-tooltip')
  widget.hideTip()

  widget.setMode('expanded')
  await wait(1200)
  results.expandedBounds = w.getBounds()
  await shot(w, 'widget-expanded')

  // Stability: many fast cycles must always land on identical bounds (no drift).
  const compactSeen = new Set<string>()
  const expandedSeen = new Set<string>()
  for (let i = 0; i < 25; i++) {
    widget.setMode('compact')
    await wait(60)
    compactSeen.add(JSON.stringify(w.getBounds()))
    widget.setMode('expanded')
    await wait(60)
    expandedSeen.add(JSON.stringify(w.getBounds()))
  }
  results.cycles = { count: 25, distinctCompactBounds: [...compactSeen], distinctExpandedBounds: [...expandedSeen], rendererAlive: !w.webContents.isCrashed() }

  // Timer keeps running while compact.
  widget.setMode('compact')
  const before = s.engine.snapshot().remainingMs
  await wait(2200)
  results.timerWhileCompact = { beforeMs: before, afterMs: s.engine.snapshot().remainingMs, status: s.engine.snapshot().active?.timer.status }

  widget.setMode('expanded')
  s.engine.pause()
  await wait(900)
  await shot(w, 'widget-expanded-paused')
  s.engine.resume()
  results.audio = await s.audio.refresh()
  fs.writeFileSync(path.join(dir, 'widget-results.json'), JSON.stringify(results, null, 2))
  s.engine.stop()
  s.settings.update({ widgetMode: 'compact' })
}

export async function runCapture(win: BrowserWindow, s: Services, dir: string, send: (event: 'nav' | 'settings:changed', payload: never) => void, widget?: WidgetController) {
  fs.mkdirSync(dir, { recursive: true })
  if (process.env.FOCUSFLOW_CAPTURE_WIDGET && widget) {
    await wait(1500)
    seed(s)
    send('settings:changed', s.settings.update({ onboarded: true }) as never)
    await captureWidget(s, widget, dir)
    return
  }
  const shot = async (name: string) => {
    await wait(1200)
    const img = await win.webContents.capturePage()
    fs.writeFileSync(path.join(dir, `${name}.png`), img.toPNG())
  }
  await wait(1500)
  await shot('00-onboarding')
  seed(s)
  send('settings:changed', s.settings.update({ onboarded: true }) as never)
  for (const view of ['dashboard', 'tasks', 'spotify', 'blocking', 'stats', 'history', 'settings', 'focus']) {
    send('nav', view as never)
    await shot(view)
  }
  // FOCUSFLOW_CAPTURE_REAL_MEDIA=1: keep the real local Spotify session instead of the stand-in.
  if (process.env.FOCUSFLOW_CAPTURE_REAL_MEDIA) {
    s.engine.start({ taskId: s.tasks.list()[0]?.id ?? null, minutes: 25, profileId: 1, music: false })
    send('nav', 'spotify' as never)
    await wait(9000) // let the background cover lookup finish
    await shot('real-spotify')
    const mw = BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'FocusFlow timer')
    if (mw) fs.writeFileSync(path.join(dir, 'real-mini.png'), (await mw.webContents.capturePage()).toPNG())
    s.engine.stop()
    return
  }

  // Capture-only stand-in for a connected Spotify account (no network).
  const cover =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f97316"/><stop offset="1" stop-color="#7c3aed"/></linearGradient></defs><rect width="64" height="64" fill="url(#g)"/><circle cx="32" cy="32" r="14" fill="#0b0b0f" opacity=".55"/></svg>')
  const fakeStatus = { configured: true, connected: true, user: { name: 'Demo', product: 'premium', image: null }, premium: true, error: null }
  s.spotify.status = () => fakeStatus
  s.spotify.playback = async () => ({
    source: 'web' as const,
    isPlaying: true,
    progressMs: 61_000,
    fetchedAt: Date.now(),
    track: { id: 't1', name: 'Weightless Afternoon (Lo-Fi Mix)', artists: 'Calm Collective, Night Owl', album: 'Deep Focus', image: cover, durationMs: 214_000, uri: 'spotify:track:t1' },
    device: { id: 'd1', name: 'This PC', type: 'Computer', volume: 60, supportsVolume: true },
    shuffle: false,
    repeat: 'off',
    contextUri: null
  })
  s.spotify.emit('changed', fakeStatus)

  const task = s.tasks.list()[0]
  s.engine.start({ taskId: task?.id ?? null, minutes: 25, profileId: 1, music: false })
  await wait(4000)
  send('nav', 'focus' as never)
  await shot('focus-active')
  send('nav', 'dashboard' as never)
  await shot('dashboard-active')
  const miniWin = BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'FocusFlow timer')
  if (miniWin) {
    await wait(800)
    fs.writeFileSync(path.join(dir, 'mini-running.png'), (await miniWin.webContents.capturePage()).toPNG())
    s.engine.pause()
    await wait(800)
    fs.writeFileSync(path.join(dir, 'mini-paused.png'), (await miniWin.webContents.capturePage()).toPNG())
    s.engine.resume()
  }
  s.engine.stop()
  await shot('summary')
}
