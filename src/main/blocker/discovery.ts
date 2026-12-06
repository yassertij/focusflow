import fs from 'node:fs'
import path from 'node:path'
import { app, shell } from 'electron'
import { categorize, isLikelyDistracting, isProtected, normalizeExe } from '@shared/blocking-rules'
import type { DiscoveredApp } from '@shared/types'

// Finds installed desktop apps from Start Menu shortcuts — the same list the
// user sees in Start, with real executable targets. Read-only.

const SKIP_NAME = /uninstall|readme|help|documentation|release notes|website|license|setup|installer|repair|\bmanual\b|support/i

function startMenuRoots(): string[] {
  const roots = [
    path.join(process.env.ProgramData ?? 'C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs')
  ]
  return roots.filter((r) => fs.existsSync(r))
}

function walk(dir: string, depth: number, out: string[]) {
  if (depth > 4) return
  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const e of entries) {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) walk(full, depth + 1, out)
    else if (e.name.toLowerCase().endsWith('.lnk')) out.push(full)
  }
}

/** Squirrel installers (Discord, Slack...) point shortcuts at Update.exe --processStart X.exe. */
function resolveSquirrel(target: string, args: string): string | null {
  const m = /--processStart\s+"?([^"\s]+\.exe)"?/i.exec(args)
  if (!m) return null
  const dir = path.dirname(target)
  try {
    const versions = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && /^app-/.test(d.name))
      .map((d) => d.name)
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
    for (const v of versions) {
      const candidate = path.join(dir, v, m[1]!)
      if (fs.existsSync(candidate)) return candidate
    }
  } catch {
    /* ignore */
  }
  return null
}

let cache: DiscoveredApp[] | null = null

export function discoverApps(refresh = false): DiscoveredApp[] {
  if (cache && !refresh) return cache
  const links: string[] = []
  for (const root of startMenuRoots()) walk(root, 0, links)
  const byPath = new Map<string, DiscoveredApp>()
  for (const lnk of links) {
    const name = path.basename(lnk, '.lnk')
    if (SKIP_NAME.test(name)) continue
    let target: string
    let args = ''
    try {
      const info = shell.readShortcutLink(lnk)
      target = info.target
      args = info.args ?? ''
    } catch {
      continue
    }
    if (!target || path.extname(target).toLowerCase() !== '.exe') continue
    let exePath = target
    if (/^update\.exe$/i.test(path.basename(target))) exePath = resolveSquirrel(target, args) ?? target
    if (!fs.existsSync(exePath)) continue
    const exeName = normalizeExe(path.basename(exePath))
    if (isProtected(exeName) || /^update\.exe$/i.test(exeName)) continue
    const key = exePath.toLowerCase()
    if (byPath.has(key)) continue
    const category = categorize(name, exeName)
    byPath.set(key, { name, exeName, exePath, category, likelyDistracting: isLikelyDistracting(category) })
  }
  cache = [...byPath.values()].sort((a, b) => a.name.localeCompare(b.name))
  return cache
}

const iconCache = new Map<string, string | null>()

export async function iconFor(exePath: string): Promise<string | null> {
  const key = exePath.toLowerCase()
  if (iconCache.has(key)) return iconCache.get(key)!
  let url: string | null = null
  try {
    if (path.isAbsolute(exePath) && fs.existsSync(exePath)) {
      const img = await app.getFileIcon(exePath, { size: 'normal' })
      url = img.isEmpty() ? null : img.toDataURL()
    }
  } catch {
    url = null
  }
  iconCache.set(key, url)
  return url
}
