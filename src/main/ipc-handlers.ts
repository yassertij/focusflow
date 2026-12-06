import fs from 'node:fs'
import path from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, shell, type IpcMainInvokeEvent } from 'electron'
import { ZodError } from 'zod'
import { findViolations } from '@shared/blocking-rules'
import { channels, type Channel, type ChannelOutput, type IpcResult } from '@shared/ipc'
import { computeStats, computeStreak, dayKey, rangeFor, startOfDay, toCsv, addDays } from '@shared/stats'
import { formatDuration } from '@shared/timer'
import type { SessionSnapshot, Settings, WidgetMode } from '@shared/types'
import type { WidgetController } from './widget'
import { discoverApps, iconFor } from './blocker/discovery'
import { sendMediaKey } from './blocker/windows'
import type { Services } from './services'

type Handler<C extends Channel> = (input: never, e: IpcMainInvokeEvent) => Promise<ChannelOutput[C]> | ChannelOutput[C]
type HandlerMap = { [C in Channel]: Handler<C> }

const EXTERNAL_LINKS = {
  'spotify-dashboard': 'https://developer.spotify.com/dashboard',
  'spotify-download': 'https://www.spotify.com/download/windows/',
  'docs-blocking': 'https://learn.microsoft.com/windows/security/application-security/application-control/app-control-for-business/'
} as const

function isTrustedSender(e: IpcMainInvokeEvent): boolean {
  const url = e.senderFrame?.url ?? ''
  if (process.env.ELECTRON_RENDERER_URL && url.startsWith(process.env.ELECTRON_RENDERER_URL)) return true
  return url.startsWith('file://')
}

export interface IpcHooks {
  onSettingsChanged: (settings: Settings) => void
  relaunch: () => void
  clearData: () => void
  showMain: (view?: string) => void
  widget: WidgetController
  quickStart: (minutes: number) => SessionSnapshot
}

export function registerIpc(s: Services, hooks: IpcHooks) {
  let webBlockedUntil = 0
  const handlers: HandlerMap = {
    'app:info': () => ({
      version: app.getVersion(),
      dbPath: s.dbPath,
      userData: app.getPath('userData'),
      platform: `${process.platform} ${process.getSystemVersion()}`,
      dbError: s.dbError,
      configErrors: [...s.settings.errors, ...s.spotifySettings.errors]
    }),
    'app:openUserData': async () => {
      await shell.openPath(app.getPath('userData'))
    },
    'app:openExternal': async (key: keyof typeof EXTERNAL_LINKS) => {
      await shell.openExternal(EXTERNAL_LINKS[key])
    },
    'app:relaunch': () => hooks.relaunch(),
    'app:setView': (view: string) => {
      if (s.settings.get().restoreLastView) s.settings.update({ lastView: view })
    },
    'app:show': (view?: string) => hooks.showMain(view),
    'mini:toggle': () => hooks.widget.toggleVisible(),
    'mini:hide': () => hooks.widget.hide(),
    'mini:setHeight': (h: number) => hooks.widget.setExpandedHeight(h),
    'widget:setMode': (mode: WidgetMode) => hooks.widget.setMode(mode),
    'widget:dragStart': () => hooks.widget.dragStart(),
    'widget:dragMove': () => hooks.widget.dragMove(),
    // Returns whether the pointer moved: the renderer treats "no" as a click.
    'widget:dragEnd': () => hooks.widget.dragEnd(),
    'widget:menu': () => hooks.widget.popupMenu(),
    'widget:hover': (on: boolean) => (on ? hooks.widget.showTip() : hooks.widget.hideTip()),
    'widget:state': () => hooks.widget.getState(),
    'audio:get': () => s.audio.refresh(),
    'audio:setVolume': (v: number) => s.audio.setVolume(v),
    'audio:setMuted': (m: boolean) => s.audio.setMuted(m),
    'audio:openSettings': async () => {
      await shell.openExternal('ms-settings:sound')
    },
    'session:setDuration': (m: number) => s.engine.setDuration(m),
    'session:quickStart': (i: { minutes: number }) => hooks.quickStart(i.minutes),

    'settings:get': () => s.settings.get(),
    'settings:update': (patch: Partial<Settings>) => {
      const next = s.settings.update(patch)
      hooks.onSettingsChanged(next)
      return next
    },

    'tasks:list': (input: { includeArchived?: boolean } | undefined) => s.tasks.list(input?.includeArchived ?? false),
    'tasks:create': (input: Parameters<typeof s.tasks.create>[0]) => s.tasks.create(input),
    'tasks:update': (input: { id: number; patch: Parameters<typeof s.tasks.update>[1] }) => s.tasks.update(input.id, input.patch),
    'tasks:delete': (id: number) => {
      if (s.engine.snapshot().active?.taskId === id) throw new Error('This task is attached to the running session. Stop the session first.')
      s.tasks.delete(id)
    },
    'tags:list': () => s.tasks.tags(),

    'projects:list': () => s.projects.list(),
    'projects:create': (i: { name: string; color: string }) => s.projects.create(i.name, i.color),
    'projects:update': (i: { id: number; name: string; color: string }) => s.projects.update(i.id, i.name, i.color),
    'projects:delete': (id: number) => s.projects.delete(id),

    'session:snapshot': () => s.engine.snapshot(),
    'session:start': (i: Parameters<typeof s.engine.start>[0]) => s.engine.start(i),
    'session:pause': () => s.engine.pause(),
    'session:resume': () => s.engine.resume(),
    'session:stop': () => s.engine.stop(),
    'session:restart': () => s.engine.restart(),
    'session:recover': (i: { action: 'resume' | 'pause' | 'end' }) => s.engine.recover(i.action),
    'session:override': () => s.engine.emergencyOverride(),
    'session:completeTask': () => s.engine.completeCurrentTask(),

    'history:list': (i: { from: number; to: number; limit: number }) => s.sessions.list(i.from, i.to, i.limit),
    'history:delete': (id: number) => {
      const rec = s.sessions.get(id)
      s.sessions.delete(id)
      if (rec?.taskId) s.tasks.recomputeActual(rec.taskId)
    },
    'stats:get': (i: { kind: 'day' | 'week' | 'month'; anchor?: number }) => {
      const range = rangeFor(i.kind, i.anchor ?? Date.now())
      return computeStats(
        s.sessions.list(range.from, range.to, 5000),
        s.tasks.allCompletedTimes(),
        s.sessions.distractions({ from: range.from, to: range.to, limit: 5000 }),
        range
      )
    },
    'stats:dashboard': () => {
      const now = Date.now()
      const today = startOfDay(now)
      const sessions = s.sessions.list(today, now + 1, 500).filter((x) => x.phase === 'focus' && x.outcome === 'completed')
      const tasks = s.tasks.list(false)
      const todayKey = dayKey(now)
      const todaysTasks = tasks.filter(
        (t) =>
          t.status === 'in_progress' ||
          (t.plannedFor !== null && dayKey(t.plannedFor) <= todayKey && t.status !== 'completed') ||
          (t.deadline !== null && t.deadline < addDays(today, 1) && t.status !== 'completed') ||
          (t.completedAt !== null && t.completedAt >= today)
      )
      return {
        todayFocusMs: sessions.reduce((a, x) => a + x.focusMs, 0),
        todayCompletedSessions: sessions.length,
        tasksCompletedToday: s.tasks.completedBetween(today, addDays(today, 1)),
        streakDays: computeStreak(s.sessions.completedFocusStarts(addDays(today, -400)), now),
        dailyGoalMin: s.settings.get().dailyGoalMin,
        todaysTasks: todaysTasks.slice(0, 12)
      }
    },
    'export:csv': async (kind: 'sessions' | 'tasks' | 'stats', e) => {
      const win = BrowserWindow.fromWebContents(e.sender) ?? undefined
      const stamp = dayKey(Date.now())
      const res = await dialog.showSaveDialog(win!, {
        title: 'Export CSV',
        defaultPath: path.join(app.getPath('documents'), `focusflow-${kind}-${stamp}.csv`),
        filters: [{ name: 'CSV', extensions: ['csv'] }]
      })
      if (res.canceled || !res.filePath) return { saved: false, path: null }
      let csv: string
      if (kind === 'tasks') {
        const projects = new Map(s.projects.list().map((p) => [p.id, p.name]))
        csv = toCsv(
          ['id', 'title', 'status', 'priority', 'project', 'tags', 'estimated_min', 'actual_min', 'deadline', 'created', 'completed', 'description'],
          s.tasks.list(true).map((t) => [
            t.id,
            t.title,
            t.status,
            t.priority,
            t.projectId ? projects.get(t.projectId) : '',
            t.tags.join('; '),
            t.estimatedMin,
            Math.round(t.actualMs / 60000),
            t.deadline ? new Date(t.deadline).toLocaleString() : '',
            new Date(t.createdAt).toLocaleString(),
            t.completedAt ? new Date(t.completedAt).toLocaleString() : '',
            t.description
          ])
        )
      } else if (kind === 'sessions') {
        csv = toCsv(
          ['id', 'type', 'outcome', 'started', 'ended', 'planned_min', 'focus_min', 'task', 'profile', 'distractions'],
          s.sessions.list(0, Date.now() + 1, 100000).map((r) => [
            r.id,
            r.phase,
            r.outcome,
            new Date(r.startedAt).toLocaleString(),
            r.endedAt ? new Date(r.endedAt).toLocaleString() : '',
            Math.round(r.plannedMs / 60000),
            (r.focusMs / 60000).toFixed(1),
            r.taskTitle ?? '',
            r.profileName ?? '',
            r.distractions
          ])
        )
      } else {
        const rows: unknown[][] = []
        for (const kindName of ['day', 'week', 'month'] as const) {
          const range = rangeFor(kindName, Date.now())
          const st = computeStats(
            s.sessions.list(range.from, range.to, 5000),
            s.tasks.allCompletedTimes(),
            s.sessions.distractions({ from: range.from, to: range.to, limit: 5000 }),
            range
          )
          rows.push([
            kindName,
            dayKey(range.from),
            (st.focusMs / 60000).toFixed(1),
            (st.interruptedMs / 60000).toFixed(1),
            st.completedSessions,
            st.interruptedSessions,
            formatDuration(st.averageSessionMs),
            `${Math.round(st.completionRate * 100)}%`,
            st.tasksCompleted,
            st.distractions
          ])
        }
        csv = toCsv(
          ['period', 'from', 'focus_min_completed', 'focus_min_interrupted', 'completed_sessions', 'interrupted_sessions', 'average_session', 'completion_rate', 'tasks_completed', 'distractions'],
          rows
        )
      }
      fs.writeFileSync(res.filePath, '\ufeff' + csv, 'utf8')
      return { saved: true, path: res.filePath }
    },

    'profiles:list': () => s.profiles.list(),
    'profiles:save': (i: Parameters<typeof s.profiles.save>[0]) => s.profiles.save(i),
    'profiles:duplicate': (id: number) => s.profiles.duplicate(id),
    'profiles:delete': (id: number) => {
      if (s.engine.snapshot().active?.profileId === id) throw new Error('This profile is used by the running session.')
      s.profiles.delete(id)
      if (s.settings.get().defaultProfileId === id) hooks.onSettingsChanged(s.settings.update({ defaultProfileId: null }))
    },

    'apps:list': () => s.apps.list(),
    'apps:discover': (i: { refresh: boolean }) => discoverApps(i.refresh),
    'apps:add': (i: { name: string; exePath: string }) => s.apps.add(i.name, i.exePath),
    'apps:pick': async (_: undefined, e) => {
      const win = BrowserWindow.fromWebContents(e.sender) ?? undefined
      const res = await dialog.showOpenDialog(win!, {
        title: 'Choose an application',
        defaultPath: process.env.ProgramFiles ?? 'C:\\Program Files',
        filters: [{ name: 'Applications', extensions: ['exe'] }],
        properties: ['openFile']
      })
      const file = res.filePaths[0]
      if (res.canceled || !file) return null
      return s.apps.add(path.basename(file, path.extname(file)), file)
    },
    'apps:remove': (id: number) => s.apps.remove(id),
    'apps:updateCategory': (i: { id: number; category: Parameters<typeof s.apps.setCategory>[1] }) => s.apps.setCategory(i.id, i.category),
    'apps:icon': async (p: string) => (/\.exe$/i.test(p) && path.isAbsolute(p) ? iconFor(p) : null),
    'apps:running': async () => {
      const procs = await s.blocker.listRunning()
      const seen = new Map<string, { name: string; pid: number }>()
      for (const p of procs) if (p.path && !seen.has(p.name.toLowerCase())) seen.set(p.name.toLowerCase(), { name: p.name, pid: p.pid })
      return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name))
    },
    'blocker:status': () => s.blocker.status(),
    'blocker:test': async (profileId: number) => {
      // Dry run: which running processes would this profile block right now? Nothing is closed.
      const profile = s.profiles.get(profileId)
      if (!profile) throw new Error('Profile not found')
      const procs = await s.blocker.listRunning()
      const v = findViolations(procs, {
        blocked: s.apps.byIds(profile.blockedAppIds),
        allowed: s.apps.byIds(profile.allowedAppIds),
        allowSpotify: profile.allowSpotify,
        selfPids: s.selfPids()
      })
      return { matched: v.length, names: [...new Set(v.map((x) => x.app.name))] }
    },
    'distractions:list': (i: { sessionId?: number; limit: number }) => s.sessions.distractions(i),

    'spotify:status': () => s.spotify.status(),
    'spotify:settings': () => s.spotifySettings.get(),
    'spotify:updateSettings': (patch: Parameters<typeof s.spotifySettings.update>[0]) => {
      const before = s.spotifySettings.get().clientId
      const next = s.spotifySettings.update(patch)
      if (patch.clientId !== undefined && patch.clientId !== before) s.spotify.disconnect()
      return next
    },
    'spotify:connect': () => s.spotify.connect(),
    'spotify:disconnect': () => s.spotify.disconnect(),
    'spotify:playback': async () => {
      // Prefer the Web API (full control); fall back to the local Spotify app via Windows.
      if (s.spotify.status().connected && Date.now() >= webBlockedUntil) {
        try {
          const web = await s.spotify.playback()
          if (web?.track) return web
        } catch (e) {
          // Blocked Client ID: stop asking for a while instead of failing every poll.
          if ((e as { code?: string }).code === 'owner_premium_required') webBlockedUntil = Date.now() + 10 * 60_000
        }
      }
      return s.media.playback()
    },
    'spotify:control': (c: { action: string; value?: unknown }) => s.spotify.control(c),
    'spotify:mediaKey': async (k: 'playpause' | 'next' | 'previous') => {
      // Talk to the Spotify session directly; fall back to a global media key.
      if (s.media.available && (await s.media.command(k))) return
      await sendMediaKey(k)
    },
    'spotify:playlists': () => s.spotify.playlists(),
    'spotify:devices': () => s.spotify.devices(),
    'spotify:transfer': (id: string) => s.spotify.transfer(id),
    'spotify:playContext': (i: { uri: string; deviceId: string | null }) => s.spotify.playContext(i.uri, i.deviceId),
    'spotify:openApp': async (i: { uri: string | null }) => {
      try {
        await shell.openExternal(i.uri ?? 'spotify:')
      } catch {
        throw new Error('The Spotify app does not seem to be installed.')
      }
    },
    'spotify:search': (i: { query: string }) => s.spotify.search(i.query),

    'data:clear': () => hooks.clearData(),
    'data:backup': () => {
      s.db.flush()
      return { path: s.db.backup(path.join(app.getPath('userData'), 'backups'), 'manual') }
    }
  }

  for (const channel of Object.keys(channels) as Channel[]) {
    const schema = channels[channel]
    const handler = handlers[channel] as (input: unknown, e: IpcMainInvokeEvent) => unknown
    ipcMain.handle(channel, async (e, payload: unknown): Promise<IpcResult<unknown>> => {
      if (!isTrustedSender(e)) return { ok: false, error: 'Untrusted sender', code: 'forbidden' }
      const parsed = schema.safeParse(payload)
      if (!parsed.success) return { ok: false, error: describeZod(parsed.error), code: 'invalid_input' }
      try {
        return { ok: true, data: await handler(parsed.data, e) }
      } catch (err) {
        const code = (err as { code?: string }).code
        return { ok: false, error: (err as Error).message || 'Unexpected error', code }
      }
    })
  }
}

function describeZod(err: ZodError): string {
  const first = err.issues[0]
  if (!first) return 'Invalid input'
  return first.path.length ? `${first.path.join('.')}: ${first.message}` : first.message
}
