import { z } from 'zod'
import type {
  AudioState,
  WidgetState,
  AppEntry,
  AppInfo,
  BlockerStatus,
  DashboardData,
  DiscoveredApp,
  DistractionEvent,
  FocusProfile,
  FocusSessionRecord,
  Project,
  SessionSnapshot,
  SessionSummary,
  Settings,
  SpotifyDevice,
  SpotifyPlayback,
  SpotifyPlaylist,
  SpotifySettings,
  SpotifyStatus,
  StatsResult,
  Task
} from './types'

// Every renderer -> main call goes through one of these channels. The main
// process validates the payload with the schema before touching any handler.

const id = z.number().int().positive()
const ts = z.number().int().nonnegative()
const minutes = z.number().int().min(1).max(600)
const text = (max: number) => z.string().trim().max(max)

const taskStatus = z.enum(['todo', 'in_progress', 'completed', 'archived'])
const taskPriority = z.enum(['low', 'medium', 'high', 'urgent'])
const blockingMode = z.enum(['off', 'warn', 'soft', 'strict'])
const recoveryPolicy = z.enum(['pause', 'resume', 'end'])
const phase = z.enum(['focus', 'short_break', 'long_break'])

const notificationPrefs = z.object({
  sessionStart: z.boolean(),
  sessionEnd: z.boolean(),
  breakStart: z.boolean(),
  breakEnd: z.boolean(),
  deadline: z.boolean(),
  blockedApp: z.boolean()
})

export const taskInput = z.object({
  title: text(200).min(1, 'Title is required'),
  description: text(5000).optional(),
  status: taskStatus.optional(),
  priority: taskPriority.optional(),
  estimatedMin: z.number().int().min(0).max(10000).nullable().optional(),
  deadline: ts.nullable().optional(),
  plannedFor: ts.nullable().optional(),
  projectId: id.nullable().optional(),
  tags: z.array(text(40).min(1)).max(20).optional()
})

export const settingsPatch = z
  .object({
    onboarded: z.boolean(),
    theme: z.enum(['dark', 'light', 'system']),
    accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    density: z.enum(['comfortable', 'compact']),
    defaultFocusMin: minutes,
    shortBreakMin: minutes,
    longBreakMin: minutes,
    sessionsBeforeLong: z.number().int().min(1).max(12),
    autoStartBreaks: z.boolean(),
    autoStartFocus: z.boolean(),
    breakReminders: z.boolean(),
    sound: z.boolean(),
    soundVolume: z.number().min(0).max(1),
    desktopNotifications: z.boolean(),
    notifications: notificationPrefs,
    sleepBehavior: z.enum(['pause', 'continue']),
    defaultProfileId: id.nullable(),
    emergencyOverrideMin: z.number().int().min(1).max(60),
    recoveryPolicy,
    launchAtStartup: z.boolean(),
    startMinimized: z.boolean(),
    minimizeToTray: z.boolean(),
    restoreLastView: z.boolean(),
    lastView: text(40),
    dailyGoalMin: z.number().int().min(10).max(960),
    locale: z.enum(['en', 'fr']),
    floatingTimer: z.boolean(),
    miniPosition: z.object({ x: z.number().int(), y: z.number().int() }).nullable(),
    widgetMode: z.enum(['compact', 'expanded']),
    widgetShowSpotify: z.boolean(),
    widgetShortcut: z.string().max(60).regex(/^$|^[A-Za-z0-9]+(\+[A-Za-z0-9]+)*$/, 'Use a shortcut like Ctrl+Alt+F')
  })
  .partial()

export const profileInput = z.object({
  id: id.optional(),
  name: text(60).min(1, 'Name is required'),
  description: text(300),
  icon: text(30),
  focusMin: minutes,
  shortBreakMin: minutes,
  longBreakMin: minutes,
  sessionsBeforeLong: z.number().int().min(1).max(12),
  playlistUri: z.string().regex(/^spotify:(playlist|album|artist|show):[A-Za-z0-9]+$/).nullable(),
  playlistName: text(200).nullable(),
  notifications: notificationPrefs,
  blockingMode,
  recoveryPolicy,
  allowSpotify: z.boolean(),
  allowedAppIds: z.array(id).max(500),
  blockedAppIds: z.array(id).max(500)
})

export const spotifySettingsPatch = z
  .object({
    clientId: z.string().trim().regex(/^[A-Za-z0-9]{0,64}$/, 'Client ID must be alphanumeric'),
    redirectPort: z.number().int().min(1024).max(65535),
    defaultPlaylistUri: z.string().regex(/^spotify:(playlist|album|artist|show):[A-Za-z0-9]+$/).nullable(),
    defaultPlaylistName: text(200).nullable(),
    autoplay: z.boolean(),
    pauseOnBreak: z.boolean(),
    startVolume: z.number().int().min(0).max(100).nullable(),
    onlineCovers: z.boolean()
  })
  .partial()

export const channels = {
  'app:info': z.void(),
  'app:openUserData': z.void(),
  'app:openExternal': z.enum(['spotify-dashboard', 'spotify-download', 'docs-blocking']),
  'app:relaunch': z.void(),
  'app:setView': text(40),
  'app:show': text(40).optional(),
  'mini:toggle': z.void(),
  'mini:hide': z.void(),
  'mini:setHeight': z.number().int().min(60).max(400),
  'widget:setMode': z.enum(['compact', 'expanded']),
  'widget:dragStart': z.void(),
  'widget:dragMove': z.void(),
  'widget:dragEnd': z.void(),
  'widget:menu': z.void(),
  'widget:hover': z.boolean(),
  'widget:state': z.void(),
  'audio:get': z.void(),
  'audio:setVolume': z.number().int().min(0).max(100),
  'audio:setMuted': z.boolean(),
  'audio:openSettings': z.void(),
  'session:setDuration': z.number().int().min(1).max(600),
  'session:quickStart': z.object({ minutes: z.number().int().min(1).max(600) }),

  'settings:get': z.void(),
  'settings:update': settingsPatch,

  'tasks:list': z.object({ includeArchived: z.boolean().optional() }).optional(),
  'tasks:create': taskInput,
  'tasks:update': z.object({ id, patch: taskInput.partial() }),
  'tasks:delete': id,
  'tags:list': z.void(),

  'projects:list': z.void(),
  'projects:create': z.object({ name: text(60).min(1), color: z.string().regex(/^#[0-9a-fA-F]{6}$/) }),
  'projects:update': z.object({ id, name: text(60).min(1), color: z.string().regex(/^#[0-9a-fA-F]{6}$/) }),
  'projects:delete': id,

  'session:snapshot': z.void(),
  'session:start': z.object({
    phase: phase.optional(),
    taskId: id.nullable(),
    minutes,
    profileId: id.nullable(),
    music: z.boolean()
  }),
  'session:pause': z.void(),
  'session:resume': z.void(),
  'session:stop': z.object({ confirmed: z.literal(true) }),
  'session:restart': z.object({ confirmed: z.literal(true) }),
  'session:recover': z.object({ action: z.enum(['resume', 'pause', 'end']) }),
  'session:override': z.void(),
  'session:completeTask': z.void(),

  'history:list': z.object({ from: ts, to: ts, limit: z.number().int().min(1).max(5000) }),
  'history:delete': id,
  'stats:get': z.object({ kind: z.enum(['day', 'week', 'month']), anchor: ts.optional() }),
  'stats:dashboard': z.void(),
  'export:csv': z.enum(['sessions', 'tasks', 'stats']),

  'profiles:list': z.void(),
  'profiles:save': profileInput,
  'profiles:duplicate': id,
  'profiles:delete': id,

  'apps:list': z.void(),
  'apps:discover': z.object({ refresh: z.boolean() }),
  'apps:add': z.object({ name: text(120).min(1), exePath: text(1024).min(1) }),
  'apps:pick': z.void(),
  'apps:remove': id,
  'apps:updateCategory': z.object({ id, category: z.enum(['game', 'social', 'communication', 'browser', 'entertainment', 'development', 'productivity', 'music', 'other']) }),
  'apps:icon': text(1024),
  'apps:running': z.void(),
  'blocker:status': z.void(),
  'blocker:test': id,
  'distractions:list': z.object({ sessionId: id.optional(), limit: z.number().int().min(1).max(1000) }),

  'spotify:status': z.void(),
  'spotify:settings': z.void(),
  'spotify:updateSettings': spotifySettingsPatch,
  'spotify:connect': z.void(),
  'spotify:disconnect': z.void(),
  'spotify:playback': z.void(),
  'spotify:control': z.discriminatedUnion('action', [
    z.object({ action: z.literal('play') }),
    z.object({ action: z.literal('pause') }),
    z.object({ action: z.literal('next') }),
    z.object({ action: z.literal('previous') }),
    z.object({ action: z.literal('seek'), value: z.number().int().min(0) }),
    z.object({ action: z.literal('volume'), value: z.number().int().min(0).max(100) }),
    z.object({ action: z.literal('shuffle'), value: z.boolean() }),
    z.object({ action: z.literal('repeat'), value: z.enum(['off', 'track', 'context']) })
  ]),
  'spotify:mediaKey': z.enum(['playpause', 'next', 'previous']),
  'spotify:playlists': z.void(),
  'spotify:devices': z.void(),
  'spotify:transfer': z.string().min(1).max(100),
  'spotify:playContext': z.object({ uri: z.string().regex(/^spotify:(playlist|album|artist|show):[A-Za-z0-9]+$/), deviceId: z.string().max(100).nullable() }),
  'spotify:openApp': z.object({ uri: z.string().regex(/^spotify:[a-z]+:[A-Za-z0-9]+$/).nullable() }),
  'spotify:search': z.object({ query: text(100).min(1) }),

  'data:clear': z.object({ confirmation: z.literal('DELETE') }),
  'data:backup': z.void()
} as const

export type Channel = keyof typeof channels
export type ChannelInput<C extends Channel> = z.input<(typeof channels)[C]>

export interface ChannelOutput {
  'app:info': AppInfo
  'app:openUserData': void
  'app:openExternal': void
  'app:relaunch': void
  'app:setView': void
  'app:show': void
  'mini:toggle': boolean
  'mini:hide': void
  'mini:setHeight': void
  'widget:setMode': WidgetState
  'widget:dragStart': void
  'widget:dragMove': void
  'widget:dragEnd': boolean
  'widget:menu': void
  'widget:hover': void
  'widget:state': WidgetState
  'audio:get': AudioState
  'audio:setVolume': AudioState
  'audio:setMuted': AudioState
  'audio:openSettings': void
  'session:setDuration': SessionSnapshot
  'session:quickStart': SessionSnapshot
  'settings:get': Settings
  'settings:update': Settings
  'tasks:list': Task[]
  'tasks:create': Task
  'tasks:update': Task
  'tasks:delete': void
  'tags:list': string[]
  'projects:list': Project[]
  'projects:create': Project
  'projects:update': Project
  'projects:delete': void
  'session:snapshot': SessionSnapshot
  'session:start': SessionSnapshot
  'session:pause': SessionSnapshot
  'session:resume': SessionSnapshot
  'session:stop': SessionSnapshot
  'session:restart': SessionSnapshot
  'session:recover': SessionSnapshot
  'session:override': SessionSnapshot
  'session:completeTask': SessionSnapshot
  'history:list': FocusSessionRecord[]
  'history:delete': void
  'stats:get': StatsResult
  'stats:dashboard': DashboardData
  'export:csv': { saved: boolean; path: string | null }
  'profiles:list': FocusProfile[]
  'profiles:save': FocusProfile
  'profiles:duplicate': FocusProfile
  'profiles:delete': void
  'apps:list': AppEntry[]
  'apps:discover': DiscoveredApp[]
  'apps:add': AppEntry
  'apps:pick': AppEntry | null
  'apps:remove': void
  'apps:updateCategory': AppEntry
  'apps:icon': string | null
  'apps:running': { name: string; pid: number }[]
  'blocker:status': BlockerStatus
  'blocker:test': { matched: number; names: string[] }
  'distractions:list': DistractionEvent[]
  'spotify:status': SpotifyStatus
  'spotify:settings': SpotifySettings
  'spotify:updateSettings': SpotifySettings
  'spotify:connect': SpotifyStatus
  'spotify:disconnect': SpotifyStatus
  'spotify:playback': SpotifyPlayback | null
  'spotify:control': SpotifyPlayback | null
  'spotify:mediaKey': void
  'spotify:playlists': SpotifyPlaylist[]
  'spotify:devices': SpotifyDevice[]
  'spotify:transfer': void
  'spotify:playContext': void
  'spotify:openApp': void
  'spotify:search': SpotifyPlaylist[]
  'data:clear': void
  'data:backup': { path: string }
}

/** Main -> renderer push events. */
export interface EventPayloads {
  'session:changed': SessionSnapshot
  'session:summary': SessionSummary
  'blocker:changed': BlockerStatus
  'blocker:blocked': { appName: string; action: string; at: number }
  'spotify:changed': SpotifyStatus
  'settings:changed': Settings
  'nav': string
  'app:error': { title: string; message: string }
  'audio:changed': AudioState
  'widget:mode': WidgetState
}
export type EventName = keyof EventPayloads
export { CHANNEL_NAMES, EVENT_NAMES } from './ipc-names'

/** Result envelope so validation and domain errors reach the UI as data. */
export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: string; code?: string }
