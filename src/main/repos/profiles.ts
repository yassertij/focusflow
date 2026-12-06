import fs from 'node:fs'
import path from 'node:path'
import type { z } from 'zod'
import type { profileInput } from '@shared/ipc'
import { categorize, isProtected, normalizeExe } from '@shared/blocking-rules'
import type { AppCategory, AppEntry, BlockingMode, FocusProfile, NotificationPrefs, RecoveryPolicy } from '@shared/types'
import type { Db } from '../db/database'

type ProfileInput = z.output<typeof profileInput>

interface ProfileRow {
  id: number
  name: string
  description: string
  icon: string
  focus_min: number
  short_break_min: number
  long_break_min: number
  sessions_before_long: number
  playlist_uri: string | null
  playlist_name: string | null
  notifications_json: string
  blocking_mode: BlockingMode
  recovery_policy: RecoveryPolicy
  allow_spotify: number
  builtin: number
}

export class ProfileRepo {
  constructor(private readonly db: Db) {}

  private hydrate(r: ProfileRow): FocusProfile {
    const ids = (table: string) =>
      this.db.all<{ application_id: number }>(`SELECT application_id FROM ${table} WHERE profile_id = ?`, [r.id]).map((x) => x.application_id)
    let notifications: NotificationPrefs
    try {
      notifications = JSON.parse(r.notifications_json) as NotificationPrefs
    } catch {
      notifications = { sessionStart: true, sessionEnd: true, breakStart: true, breakEnd: true, deadline: true, blockedApp: true }
    }
    return {
      id: r.id,
      name: r.name,
      description: r.description,
      icon: r.icon,
      focusMin: r.focus_min,
      shortBreakMin: r.short_break_min,
      longBreakMin: r.long_break_min,
      sessionsBeforeLong: r.sessions_before_long,
      playlistUri: r.playlist_uri,
      playlistName: r.playlist_name,
      notifications,
      blockingMode: r.blocking_mode,
      recoveryPolicy: r.recovery_policy,
      allowSpotify: r.allow_spotify === 1,
      builtin: r.builtin === 1,
      allowedAppIds: ids('allowed_applications'),
      blockedAppIds: ids('blocked_applications')
    }
  }

  list(): FocusProfile[] {
    return this.db.all<ProfileRow>('SELECT * FROM focus_profiles ORDER BY sort_order, id').map((r) => this.hydrate(r))
  }

  get(id: number): FocusProfile | null {
    const r = this.db.get<ProfileRow>('SELECT * FROM focus_profiles WHERE id = ?', [id])
    return r ? this.hydrate(r) : null
  }

  save(input: ProfileInput): FocusProfile {
    const overlap = input.allowedAppIds.filter((id) => input.blockedAppIds.includes(id))
    if (overlap.length) throw new Error('An application cannot be both allowed and blocked in the same profile.')
    return this.db.tx(() => {
      const values = [
        input.name,
        input.description,
        input.icon,
        input.focusMin,
        input.shortBreakMin,
        input.longBreakMin,
        input.sessionsBeforeLong,
        input.playlistUri,
        input.playlistName,
        JSON.stringify(input.notifications),
        input.blockingMode,
        input.recoveryPolicy,
        input.allowSpotify ? 1 : 0
      ]
      let id = input.id
      if (id) {
        if (!this.get(id)) throw new Error('Profile not found')
        this.db.run(
          `UPDATE focus_profiles SET name=?, description=?, icon=?, focus_min=?, short_break_min=?, long_break_min=?, sessions_before_long=?,
             playlist_uri=?, playlist_name=?, notifications_json=?, blocking_mode=?, recovery_policy=?, allow_spotify=? WHERE id = ?`,
          [...values, id]
        )
      } else {
        const order = this.db.get<{ m: number }>('SELECT coalesce(max(sort_order), 0) + 1 AS m FROM focus_profiles')?.m ?? 0
        id = this.db.run(
          `INSERT INTO focus_profiles (name, description, icon, focus_min, short_break_min, long_break_min, sessions_before_long,
             playlist_uri, playlist_name, notifications_json, blocking_mode, recovery_policy, allow_spotify, builtin, sort_order, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
          [...values, order, Date.now()]
        ).lastId
      }
      this.db.run('DELETE FROM allowed_applications WHERE profile_id = ?', [id])
      this.db.run('DELETE FROM blocked_applications WHERE profile_id = ?', [id])
      for (const a of input.allowedAppIds) this.db.run('INSERT OR IGNORE INTO allowed_applications VALUES (?, ?)', [id, a])
      for (const b of input.blockedAppIds) this.db.run('INSERT OR IGNORE INTO blocked_applications VALUES (?, ?)', [id, b])
      return this.get(id)!
    })
  }

  duplicate(id: number): FocusProfile {
    const p = this.get(id)
    if (!p) throw new Error('Profile not found')
    return this.save({ ...p, id: undefined, name: `${p.name} (copy)`.slice(0, 60) })
  }

  delete(id: number) {
    if (this.db.get<{ n: number }>('SELECT count(*) AS n FROM focus_profiles')!.n <= 1) throw new Error('Keep at least one profile.')
    this.db.run('DELETE FROM focus_profiles WHERE id = ?', [id])
  }
}

interface AppRow {
  id: number
  name: string
  exe_name: string
  exe_path: string | null
  category: AppCategory
}
const toApp = (r: AppRow): AppEntry => ({ id: r.id, name: r.name, exeName: r.exe_name, exePath: r.exe_path, category: r.category })

/** Validate a user-supplied executable path before it is stored or matched. */
export function validateExePath(p: string): string {
  const resolved = path.resolve(p)
  if (!path.isAbsolute(resolved) || !/^[a-zA-Z]:\\/.test(resolved)) throw new Error('Choose an executable on a local drive.')
  if (path.extname(resolved).toLowerCase() !== '.exe') throw new Error('Only .exe files can be added.')
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) throw new Error('That file no longer exists.')
  if (isProtected(path.basename(resolved))) throw new Error(`${path.basename(resolved)} is a protected Windows or FocusFlow process and cannot be managed.`)
  return resolved
}

export class AppRepo {
  constructor(private readonly db: Db) {}

  list(): AppEntry[] {
    return this.db.all<AppRow>('SELECT * FROM applications ORDER BY name COLLATE NOCASE').map(toApp)
  }

  byIds(ids: number[]): AppEntry[] {
    if (!ids.length) return []
    return this.db.all<AppRow>(`SELECT * FROM applications WHERE id IN (${ids.map(() => '?').join(',')})`, ids).map(toApp)
  }

  add(name: string, exePath: string, category?: AppCategory, opts: { skipFsCheck?: boolean } = {}): AppEntry {
    const resolved = opts.skipFsCheck ? exePath : validateExePath(exePath)
    const exeName = normalizeExe(path.win32.basename(resolved))
    if (isProtected(exeName)) throw new Error(`${exeName} is protected and cannot be managed.`)
    const existing = this.db.get<AppRow>('SELECT * FROM applications WHERE lower(exe_name) = lower(?) AND lower(coalesce(exe_path, \'\')) = lower(?)', [exeName, resolved])
    if (existing) return toApp(existing)
    const { lastId } = this.db.run('INSERT INTO applications (name, exe_name, exe_path, category, created_at) VALUES (?, ?, ?, ?, ?)', [
      name.trim(),
      exeName,
      resolved,
      category ?? categorize(name, exeName),
      Date.now()
    ])
    return toApp(this.db.get<AppRow>('SELECT * FROM applications WHERE id = ?', [lastId])!)
  }

  setCategory(id: number, category: AppCategory): AppEntry {
    this.db.run('UPDATE applications SET category = ? WHERE id = ?', [category, id])
    const r = this.db.get<AppRow>('SELECT * FROM applications WHERE id = ?', [id])
    if (!r) throw new Error('Application not found')
    return toApp(r)
  }

  remove(id: number) {
    this.db.run('DELETE FROM applications WHERE id = ?', [id])
  }
}
