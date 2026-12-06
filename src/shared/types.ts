// Domain types shared by the main process, preload and renderer.

export type TaskStatus = 'todo' | 'in_progress' | 'completed' | 'archived'
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent'

export interface Project {
  id: number
  name: string
  color: string
  createdAt: number
  taskCount: number
}

export interface Task {
  id: number
  title: string
  description: string
  status: TaskStatus
  priority: TaskPriority
  estimatedMin: number | null
  actualMs: number
  createdAt: number
  updatedAt: number
  completedAt: number | null
  deadline: number | null
  plannedFor: number | null
  projectId: number | null
  tags: string[]
}

export type Phase = 'focus' | 'short_break' | 'long_break'
export type TimerStatus = 'idle' | 'running' | 'paused' | 'completed'
export type SessionOutcome = 'completed' | 'interrupted' | 'abandoned'

export type BlockingMode = 'off' | 'warn' | 'soft' | 'strict'
export type RecoveryPolicy = 'pause' | 'resume' | 'end'
export type SleepBehavior = 'pause' | 'continue'

export interface TimerState {
  phase: Phase
  status: TimerStatus
  plannedMs: number
  /** Focus time accumulated over finished run segments. */
  accumulatedMs: number
  /** Wall-clock start of the current run segment, null while paused. */
  runStartedAt: number | null
  /** Time inside run segments that must not count (system sleep). */
  excludedMs: number
  startedAt: number
}

export interface ActiveSession {
  sessionId: number
  timer: TimerState
  taskId: number | null
  taskTitle: string | null
  profileId: number | null
  profileName: string | null
  blockingMode: BlockingMode
  musicEnabled: boolean
  cycleIndex: number
  sessionsBeforeLong: number
  overrideUntil: number | null
  distractions: number
  lastHeartbeat: number
}

export interface SessionSnapshot {
  active: ActiveSession | null
  remainingMs: number
  elapsedMs: number
  progress: number
  now: number
  completedFocusToday: number
  recovery: RecoveryInfo | null
}

export interface RecoveryInfo {
  sessionId: number
  phase: Phase
  taskTitle: string | null
  elapsedMs: number
  plannedMs: number
  lastHeartbeat: number
  policy: RecoveryPolicy
}

export interface SessionSummary {
  sessionId: number
  phase: Phase
  outcome: SessionOutcome
  plannedMs: number
  focusMs: number
  taskId: number | null
  taskTitle: string | null
  profileId: number | null
  distractions: number
  tasksCompletedDuring: number
  startedAt: number
  endedAt: number
  nextPhase: Phase
}

export interface FocusSessionRecord {
  id: number
  phase: Phase
  outcome: SessionOutcome | 'active'
  plannedMs: number
  focusMs: number
  startedAt: number
  endedAt: number | null
  taskId: number | null
  taskTitle: string | null
  profileId: number | null
  profileName: string | null
  distractions: number
}

export interface AppEntry {
  id: number
  name: string
  exeName: string
  exePath: string | null
  category: AppCategory
}

export type AppCategory =
  | 'game'
  | 'social'
  | 'communication'
  | 'browser'
  | 'entertainment'
  | 'development'
  | 'productivity'
  | 'music'
  | 'other'

export interface DiscoveredApp {
  name: string
  exeName: string
  exePath: string
  category: AppCategory
  likelyDistracting: boolean
}

export interface NotificationPrefs {
  sessionStart: boolean
  sessionEnd: boolean
  breakStart: boolean
  breakEnd: boolean
  deadline: boolean
  blockedApp: boolean
}

export interface FocusProfile {
  id: number
  name: string
  description: string
  icon: string
  focusMin: number
  shortBreakMin: number
  longBreakMin: number
  sessionsBeforeLong: number
  playlistUri: string | null
  playlistName: string | null
  notifications: NotificationPrefs
  blockingMode: BlockingMode
  recoveryPolicy: RecoveryPolicy
  allowSpotify: boolean
  builtin: boolean
  allowedAppIds: number[]
  blockedAppIds: number[]
}

export interface DistractionEvent {
  id: number
  sessionId: number | null
  appName: string
  exeName: string
  action: 'warned' | 'closed' | 'force_closed' | 'failed' | 'override'
  detail: string
  occurredAt: number
}

export interface BlockerStatus {
  available: boolean
  running: boolean
  mode: BlockingMode
  restricted: { name: string; exeName: string }[]
  overrideUntil: number | null
  lastError: string | null
  scanner: 'cim' | 'tasklist' | 'none'
}

export type ThemePref = 'dark' | 'light' | 'system'
export type Density = 'comfortable' | 'compact'

export interface Settings {
  onboarded: boolean
  theme: ThemePref
  accent: string
  density: Density
  defaultFocusMin: number
  shortBreakMin: number
  longBreakMin: number
  sessionsBeforeLong: number
  autoStartBreaks: boolean
  autoStartFocus: boolean
  breakReminders: boolean
  sound: boolean
  soundVolume: number
  desktopNotifications: boolean
  notifications: NotificationPrefs
  sleepBehavior: SleepBehavior
  defaultProfileId: number | null
  emergencyOverrideMin: number
  recoveryPolicy: RecoveryPolicy
  launchAtStartup: boolean
  startMinimized: boolean
  minimizeToTray: boolean
  restoreLastView: boolean
  lastView: string
  dailyGoalMin: number
  locale: 'en' | 'fr'
  /** Show the always-on-top mini timer while a session runs. */
  floatingTimer: boolean
  /** Screen position (DIP) of the compact icon; the expanded widget opens from here. */
  miniPosition: { x: number; y: number } | null
  widgetMode: WidgetMode
  widgetShowSpotify: boolean
  /** Electron accelerator that shows/hides the widget, e.g. "CommandOrControl+Alt+F". Empty = none. */
  widgetShortcut: string
}

export interface SpotifySettings {
  clientId: string
  redirectPort: number
  defaultPlaylistUri: string | null
  defaultPlaylistName: string | null
  autoplay: boolean
  pauseOnBreak: boolean
  startVolume: number | null
  /** When Spotify publishes no cover, look it up by artist + title (iTunes, then Deezer). */
  onlineCovers: boolean
}

/** Default Windows output device (Core Audio). */
export interface AudioState {
  available: boolean
  volume: number
  muted: boolean
  error: string | null
}

export type WidgetMode = 'compact' | 'expanded'

export interface WidgetState {
  mode: WidgetMode
  /** Icon centre inside the window (DIP): the open/close animation grows from here. */
  originX: number
  originY: number
}

export interface SpotifyStatus {
  configured: boolean
  connected: boolean
  user: { name: string; product: string; image: string | null } | null
  premium: boolean
  error: string | null
}

export interface SpotifyTrack {
  id: string
  name: string
  artists: string
  album: string
  image: string | null
  durationMs: number
  uri: string
}

export interface SpotifyPlayback {
  /** 'web' = Spotify Web API (full control); 'windows' = read from the local Spotify app via Windows. */
  source: 'web' | 'windows'
  isPlaying: boolean
  progressMs: number
  fetchedAt: number
  track: SpotifyTrack | null
  device: { id: string | null; name: string; type: string; volume: number | null; supportsVolume: boolean } | null
  shuffle: boolean
  repeat: 'off' | 'track' | 'context'
  contextUri: string | null
}

export interface SpotifyPlaylist {
  id: string
  name: string
  uri: string
  image: string | null
  owner: string
  trackCount: number | null
}

export interface SpotifyDevice {
  id: string
  name: string
  type: string
  isActive: boolean
}

export interface StatsRange {
  from: number
  to: number
}

export interface StatsResult {
  focusMs: number
  interruptedMs: number
  completedSessions: number
  interruptedSessions: number
  averageSessionMs: number
  completionRate: number
  tasksCompleted: number
  distractions: number
  byHour: { hour: number; focusMs: number }[]
  byDay: { date: string; label: string; focusMs: number; interruptedMs: number; sessions: number }[]
  topTasks: { taskId: number; title: string; focusMs: number }[]
  topDistractions: { name: string; count: number }[]
}

export interface DashboardData {
  todayFocusMs: number
  todayCompletedSessions: number
  tasksCompletedToday: number
  streakDays: number
  dailyGoalMin: number
  todaysTasks: Task[]
}

export interface AppInfo {
  version: string
  dbPath: string
  userData: string
  platform: string
  dbError: string | null
  configErrors: string[]
}
