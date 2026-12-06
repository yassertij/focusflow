import { settingsPatch, spotifySettingsPatch } from '@shared/ipc'
import type { Settings, SpotifySettings } from '@shared/types'
import type { Db } from '../db/database'

export const DEFAULT_SETTINGS: Settings = {
  onboarded: false,
  theme: 'dark',
  accent: '#1DB954',
  density: 'comfortable',
  defaultFocusMin: 25,
  shortBreakMin: 5,
  longBreakMin: 15,
  sessionsBeforeLong: 4,
  autoStartBreaks: false,
  autoStartFocus: false,
  breakReminders: true,
  sound: true,
  soundVolume: 0.7,
  desktopNotifications: true,
  notifications: { sessionStart: true, sessionEnd: true, breakStart: true, breakEnd: true, deadline: true, blockedApp: true },
  sleepBehavior: 'pause',
  defaultProfileId: null,
  emergencyOverrideMin: 5,
  recoveryPolicy: 'pause',
  launchAtStartup: false,
  startMinimized: false,
  minimizeToTray: true,
  restoreLastView: true,
  lastView: 'dashboard',
  dailyGoalMin: 120,
  locale: 'en',
  floatingTimer: true,
  miniPosition: null,
  widgetMode: 'compact',
  widgetShowSpotify: true,
  widgetShortcut: 'CommandOrControl+Alt+F'
}

export const DEFAULT_SPOTIFY: SpotifySettings = {
  clientId: '',
  redirectPort: 8888,
  defaultPlaylistUri: null,
  defaultPlaylistName: null,
  autoplay: true,
  pauseOnBreak: false,
  startVolume: null,
  onlineCovers: true
}

/**
 * Key/value settings. Every stored value is re-validated on read: a corrupt or
 * hand-edited entry falls back to its default and is reported, never crashes.
 */
class KvStore<T extends object> {
  readonly errors: string[] = []

  constructor(
    private readonly db: Db,
    private readonly table: 'user_settings' | 'spotify_settings',
    private readonly defaults: T,
    private readonly schema: { safeParse: (v: unknown) => { success: boolean; data?: unknown } }
  ) {}

  get(): T {
    const out = { ...this.defaults } as Record<string, unknown>
    for (const row of this.db.all<{ key: string; value: string }>(`SELECT key, value FROM ${this.table}`)) {
      if (!(row.key in this.defaults)) continue
      try {
        const value = JSON.parse(row.value) as unknown
        const parsed = this.schema.safeParse({ [row.key]: value })
        if (parsed.success) out[row.key] = value
        else this.errors.push(`Invalid value for "${row.key}" was reset to its default.`)
      } catch {
        this.errors.push(`Unreadable value for "${row.key}" was reset to its default.`)
      }
    }
    return out as T
  }

  update(patch: Partial<T>): T {
    this.db.tx(() => {
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined || !(k in this.defaults)) continue
        this.db.run(`INSERT INTO ${this.table} (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, [k, JSON.stringify(v)])
      }
    })
    return this.get()
  }
}

export class SettingsRepo extends KvStore<Settings> {
  constructor(db: Db) {
    super(db, 'user_settings', DEFAULT_SETTINGS, settingsPatch)
  }
}

export class SpotifySettingsRepo extends KvStore<SpotifySettings> {
  constructor(db: Db) {
    super(db, 'spotify_settings', DEFAULT_SPOTIFY, spotifySettingsPatch)
  }
}
