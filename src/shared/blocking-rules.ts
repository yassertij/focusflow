import type { AppCategory, AppEntry, BlockingMode } from './types'

// Processes FocusFlow will never touch, whatever a profile says. Matching is
// case-insensitive on the executable name.
export const PROTECTED_PROCESSES: ReadonlySet<string> = new Set(
  [
    'system', 'idle', 'registry', 'secure system', 'memory compression',
    'smss.exe', 'csrss.exe', 'wininit.exe', 'winlogon.exe', 'services.exe', 'lsass.exe', 'lsaiso.exe',
    'svchost.exe', 'dwm.exe', 'explorer.exe', 'fontdrvhost.exe', 'sihost.exe', 'ctfmon.exe',
    'taskhostw.exe', 'runtimebroker.exe', 'searchhost.exe', 'searchindexer.exe', 'searchapp.exe',
    'startmenuexperiencehost.exe', 'shellexperiencehost.exe', 'textinputhost.exe', 'applicationframehost.exe',
    'systemsettings.exe', 'conhost.exe', 'audiodg.exe', 'spoolsv.exe', 'dllhost.exe', 'wmiprvse.exe',
    'taskmgr.exe', 'msmpeng.exe', 'nissrv.exe', 'mssense.exe', 'securityhealthservice.exe',
    'securityhealthsystray.exe', 'smartscreen.exe', 'wuauclt.exe', 'usoclient.exe', 'mousocoreworker.exe',
    'trustedinstaller.exe', 'tiworker.exe', 'consent.exe', 'logonui.exe', 'lockapp.exe', 'userinit.exe',
    'msedgewebview2.exe', 'powershell.exe', 'pwsh.exe', 'cmd.exe', 'windowsterminal.exe', 'openconsole.exe',
    'mmc.exe', 'regedit.exe', 'utilman.exe', 'osk.exe', 'narrator.exe', 'magnify.exe', 'atbroker.exe',
    'shutdown.exe', 'werfault.exe', 'wermgr.exe', 'focusflow.exe', 'electron.exe'
  ].map((n) => n.toLowerCase())
)

export function normalizeExe(name: string): string {
  const base = name.replace(/\\/g, '/').split('/').pop() ?? name
  const lower = base.trim().toLowerCase()
  return lower.endsWith('.exe') ? lower : `${lower}.exe`
}

export function isProtected(exeName: string): boolean {
  return PROTECTED_PROCESSES.has(normalizeExe(exeName)) || PROTECTED_PROCESSES.has(exeName.trim().toLowerCase())
}

export interface RunningProcess {
  pid: number
  name: string
  path: string | null
}

export interface RuleSet {
  blocked: AppEntry[]
  allowed: AppEntry[]
  allowSpotify: boolean
  selfPids: ReadonlySet<number>
}

export type Verdict =
  | { action: 'allow'; reason: 'self' | 'protected' | 'allowlisted' | 'spotify' | 'not-listed' }
  | { action: 'block'; app: AppEntry }

function matches(app: AppEntry, proc: RunningProcess): boolean {
  if (app.exePath && proc.path) {
    if (app.exePath.toLowerCase() === proc.path.toLowerCase()) return true
  }
  return normalizeExe(app.exeName) === normalizeExe(proc.name)
}

/**
 * Decide what to do with a running process. Order matters: safety rules come
 * first so no profile can ever target FocusFlow or a Windows component.
 */
export function evaluate(proc: RunningProcess, rules: RuleSet): Verdict {
  if (rules.selfPids.has(proc.pid)) return { action: 'allow', reason: 'self' }
  if (isProtected(proc.name)) return { action: 'allow', reason: 'protected' }
  if (rules.allowed.some((a) => matches(a, proc))) return { action: 'allow', reason: 'allowlisted' }
  if (rules.allowSpotify && normalizeExe(proc.name) === 'spotify.exe') return { action: 'allow', reason: 'spotify' }
  const hit = rules.blocked.find((a) => matches(a, proc))
  return hit ? { action: 'block', app: hit } : { action: 'allow', reason: 'not-listed' }
}

export function findViolations(procs: RunningProcess[], rules: RuleSet): { proc: RunningProcess; app: AppEntry }[] {
  const out: { proc: RunningProcess; app: AppEntry }[] = []
  for (const proc of procs) {
    const v = evaluate(proc, rules)
    if (v.action === 'block') out.push({ proc, app: v.app })
  }
  return out
}

/** Collapse multi-process apps (Discord, Steam...) into one alert per app. */
export function groupByApp(violations: { proc: RunningProcess; app: AppEntry }[]) {
  const map = new Map<number, { app: AppEntry; pids: number[] }>()
  for (const v of violations) {
    const g = map.get(v.app.id) ?? { app: v.app, pids: [] }
    g.pids.push(v.proc.pid)
    map.set(v.app.id, g)
  }
  return [...map.values()]
}

export const MODE_INFO: Record<BlockingMode, { label: string; detail: string }> = {
  off: { label: 'Off', detail: 'No restrictions. Distractions are not tracked.' },
  warn: { label: 'Warn only', detail: 'Notifies you and logs the distraction. Nothing is closed.' },
  soft: {
    label: 'Soft block',
    detail: 'Asks the app to close politely, force-closes it if it is still open after a grace period, and catches relaunches.'
  },
  strict: {
    label: 'Strict',
    detail: 'Force-closes blocked apps immediately and rescans every second. Runs without admin rights; see docs for OS-level enforcement.'
  }
}

const CATEGORY_RULES: [RegExp, AppCategory][] = [
  [/steam|epic ?games|battle\.?net|riot|valorant|league of legends|minecraft|roblox|ubisoft|uplay|ea app|origin|gog galaxy|xbox|fortnite|overwatch|genshin|game/i, 'game'],
  [/discord|telegram|whatsapp|signal|slack|teams|skype|messenger|zoom|viber|wechat|element/i, 'communication'],
  [/instagram|tiktok|facebook|twitter|reddit|snapchat|pinterest|threads/i, 'social'],
  [/chrome|firefox|\bedge\b|msedge|\bopera\b|brave|vivaldi|\barc\b|browser|\btor\b/i, 'browser'],
  [/netflix|prime video|disney|vlc|plex|twitch|youtube|mpc-hc|kodi|stremio|hulu|crunchyroll/i, 'entertainment'],
  [/spotify|music|itunes|deezer|tidal|foobar|winamp|aimp/i, 'music'],
  [/code|visual studio|intellij|pycharm|webstorm|rider|clion|goland|android studio|git|terminal|sublime|notepad\+\+|cursor|neovim|vim|docker|postman|figma|unity|godot|blender/i, 'development'],
  [/word|excel|powerpoint|outlook|onenote|notion|obsidian|libreoffice|acrobat|todo|calendar|evernote|zotero|anki/i, 'productivity']
]

export function categorize(name: string, exeName = ''): AppCategory {
  const hay = `${name} ${exeName}`
  for (const [re, cat] of CATEGORY_RULES) if (re.test(hay)) return cat
  return 'other'
}

export function isLikelyDistracting(category: AppCategory): boolean {
  return category === 'game' || category === 'social' || category === 'entertainment' || category === 'communication'
}
