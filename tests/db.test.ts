import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { Db } from '../src/main/db/database'
import { migrations } from '../src/main/db/migrations'
import { TaskRepo } from '../src/main/repos/tasks'
import { memoryDb } from './helpers'

describe('database + migrations', () => {
  it('migrates a fresh database to the latest version with built-in profiles', async () => {
    const { db, profiles } = await memoryDb()
    expect(db.userVersion()).toBe(migrations.length)
    const list = profiles.list()
    expect(list.map((p) => p.name)).toEqual(['Programming', 'Studying', 'Writing', 'Office Work', 'Custom Profile'])
    // No app is blocked by default — the user decides.
    expect(list.every((p) => p.blockedAppIds.length === 0)).toBe(true)
    const tables = db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table'").map((r) => r.name)
    for (const t of ['tasks', 'projects', 'tags', 'task_tags', 'focus_sessions', 'focus_profiles', 'allowed_applications', 'blocked_applications', 'distraction_events', 'user_settings', 'spotify_settings'])
      expect(tables).toContain(t)
  })

  it('persists to disk atomically and reopens without re-running migrations', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-'))
    const file = path.join(dir, 'test.db')
    const db = await Db.open(file, { backupDir: path.join(dir, 'b') })
    new TaskRepo(db).create({ title: 'Persist me' })
    db.close()
    expect(fs.existsSync(file)).toBe(true)
    expect(fs.existsSync(`${file}.tmp`)).toBe(false)

    const again = await Db.open(file, { backupDir: path.join(dir, 'b') })
    expect(new TaskRepo(again).list().map((t) => t.title)).toEqual(['Persist me'])
    expect(again.all('SELECT * FROM focus_profiles')).toHaveLength(5)
    const backup = again.backup(path.join(dir, 'b'), 'manual')
    expect(fs.existsSync(backup)).toBe(true)
    again.close()
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('rolls back a failed transaction', async () => {
    const { db, tasks } = await memoryDb()
    expect(() =>
      db.tx(() => {
        tasks.create({ title: 'will vanish' })
        throw new Error('boom')
      })
    ).toThrow('boom')
    expect(tasks.list()).toHaveLength(0)
  })
})

describe('tasks', () => {
  it('supports full CRUD with tags and projects', async () => {
    const { tasks, projects } = await memoryDb()
    const p = projects.create('Thesis', '#8B5CF6')
    const t = tasks.create({ title: 'Write chapter 2', priority: 'high', estimatedMin: 90, projectId: p.id, tags: ['writing', 'deep'] })
    expect(t).toMatchObject({ title: 'Write chapter 2', status: 'todo', priority: 'high', estimatedMin: 90, projectId: p.id, tags: ['deep', 'writing'] })

    const u = tasks.update(t.id, { status: 'completed', tags: ['writing'] }, 5000)
    expect(u.status).toBe('completed')
    expect(u.completedAt).toBe(5000)
    expect(u.tags).toEqual(['writing'])
    expect(tasks.tags()).toEqual(['writing']) // orphan tag removed

    const reopened = tasks.update(t.id, { status: 'todo' })
    expect(reopened.completedAt).toBeNull()

    projects.delete(p.id)
    expect(tasks.get(t.id)?.projectId).toBeNull()

    tasks.delete(t.id)
    expect(tasks.get(t.id)).toBeNull()
  })

  it('hides archived tasks unless asked', async () => {
    const { tasks } = await memoryDb()
    tasks.create({ title: 'a' })
    tasks.create({ title: 'b', status: 'archived' })
    expect(tasks.list()).toHaveLength(1)
    expect(tasks.list(true)).toHaveLength(2)
  })

  it('derives actual time from finished sessions so nothing is double counted', async () => {
    const { tasks, sessions } = await memoryDb()
    const t = tasks.create({ title: 'Track me' })
    const base = { taskId: t.id, taskTitle: t.title, profileId: null, profileName: null, blockingMode: 'off' as const, musicEnabled: false, cycleIndex: 0, sessionsBeforeLong: 4, overrideUntil: null, distractions: 0, lastHeartbeat: 0 }
    const timer = { phase: 'focus' as const, status: 'running' as const, plannedMs: 1_500_000, accumulatedMs: 0, runStartedAt: 0, excludedMs: 0, startedAt: 0 }
    const s1 = sessions.insertActive({ ...base, timer })
    expect(sessions.finalize(s1, 'completed', 1_500_000, 1_500_000)).toBe(true)
    expect(sessions.finalize(s1, 'completed', 1_500_000, 1_500_000)).toBe(false) // idempotent
    tasks.recomputeActual(t.id)
    tasks.recomputeActual(t.id)
    expect(tasks.get(t.id)?.actualMs).toBe(1_500_000)

    const s2 = sessions.insertActive({ ...base, timer: { ...timer, startedAt: 2_000_000 } })
    sessions.finalize(s2, 'interrupted', 600_000, 2_600_000)
    tasks.recomputeActual(t.id)
    expect(tasks.get(t.id)?.actualMs).toBe(2_100_000)
  })
})

describe('profiles, apps and settings', () => {
  it('saves allow/block lists and refuses overlaps', async () => {
    const { profiles, apps } = await memoryDb()
    const steam = apps.add('Steam', 'C:\\Games\\Steam\\steam.exe', undefined, { skipFsCheck: true })
    const code = apps.add('VS Code', 'C:\\Apps\\Code\\Code.exe', undefined, { skipFsCheck: true })
    expect(steam.category).toBe('game')
    expect(apps.add('Steam again', 'C:\\Games\\Steam\\steam.exe', undefined, { skipFsCheck: true }).id).toBe(steam.id)

    const prog = profiles.list()[0]!
    const saved = profiles.save({ ...prog, blockedAppIds: [steam.id], allowedAppIds: [code.id] })
    expect(saved.blockedAppIds).toEqual([steam.id])
    expect(saved.allowedAppIds).toEqual([code.id])
    expect(() => profiles.save({ ...prog, blockedAppIds: [steam.id], allowedAppIds: [steam.id] })).toThrow(/both allowed and blocked/)

    const copy = profiles.duplicate(prog.id)
    expect(copy.name).toBe('Programming (copy)')
    expect(copy.blockedAppIds).toEqual([steam.id])
    expect(copy.builtin).toBe(false)

    apps.remove(steam.id)
    expect(profiles.get(prog.id)?.blockedAppIds).toEqual([])
  })

  it('refuses to manage protected Windows processes', async () => {
    const { apps } = await memoryDb()
    expect(() => apps.add('Explorer', 'C:\\Windows\\explorer.exe', undefined, { skipFsCheck: true })).toThrow(/protected/)
  })

  it('falls back to defaults when a stored setting is invalid', async () => {
    const { db, settings } = await memoryDb()
    settings.update({ defaultFocusMin: 50, theme: 'light' })
    expect(settings.get()).toMatchObject({ defaultFocusMin: 50, theme: 'light' })
    db.run("UPDATE user_settings SET value = '\"purple\"' WHERE key = 'theme'")
    db.run("INSERT INTO user_settings (key, value) VALUES ('sound', '{not json')")
    const s = settings.get()
    expect(s.theme).toBe('dark')
    expect(s.sound).toBe(true)
    expect(settings.errors.length).toBe(2)
  })
})
