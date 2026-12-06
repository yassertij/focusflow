import { describe, expect, it } from 'vitest'
import { BlockerEngine } from '../src/main/blocker/engine'
import { SessionEngine, type Notifier } from '../src/main/session-engine'
import type { SessionSummary } from '@shared/types'
import { memoryDb } from './helpers'

const MIN = 60_000

async function setup(start = 1_700_000_000_000) {
  const repos = await memoryDb()
  let now = start
  const notes: string[] = []
  const notifier: Notifier = { notify: (kind, title) => notes.push(`${kind}:${title}`) }
  const blocker = new BlockerEngine(null, null, { now: () => now })
  const make = () =>
    new SessionEngine({
      ...repos,
      blocker,
      settings: () => repos.settings.get(),
      notifier,
      music: { onFocusStart: async () => null, onBreakStart: async () => undefined },
      selfPids: () => new Set([1]),
      now: () => now
    })
  const engine = make()
  const summaries: SessionSummary[] = []
  engine.on('summary', (s: SessionSummary) => summaries.push(s))
  return { ...repos, engine, make, blocker, notes, summaries, advance: (ms: number) => (now += ms), now: () => now }
}

describe('session engine', () => {
  it('runs a full focus session and credits the task once', async () => {
    const env = await setup()
    const task = env.tasks.create({ title: 'Essay' })
    env.engine.start({ taskId: task.id, minutes: 25, profileId: null, music: false })
    expect(env.tasks.get(task.id)?.status).toBe('in_progress')
    expect(env.notes).toContain('sessionStart:Focus session started')

    env.advance(10 * MIN)
    env.engine.pause()
    env.advance(30 * MIN) // paused time must not count
    env.engine.resume()
    env.advance(15 * MIN)
    env.engine.tick()

    expect(env.engine.hasActive()).toBe(false)
    expect(env.summaries).toHaveLength(1)
    expect(env.summaries[0]).toMatchObject({ outcome: 'completed', focusMs: 25 * MIN, nextPhase: 'short_break' })
    expect(env.tasks.get(task.id)?.actualMs).toBe(25 * MIN)
    env.engine.tick()
    expect(env.tasks.get(task.id)?.actualMs).toBe(25 * MIN)
  })

  it('records an early stop as interrupted with the real elapsed time', async () => {
    const env = await setup()
    env.engine.start({ taskId: null, minutes: 50, profileId: null, music: false })
    env.advance(12 * MIN)
    env.engine.stop()
    const [rec] = env.sessions.list(0, env.now() + 1)
    expect(rec).toMatchObject({ outcome: 'interrupted', focusMs: 12 * MIN })
  })

  it('changes the duration of a running session without losing elapsed time', async () => {
    const env = await setup()
    env.engine.start({ taskId: null, minutes: 25, profileId: null, music: false })
    env.advance(10 * MIN)
    env.engine.setDuration(45)
    expect(env.engine.snapshot().remainingMs).toBe(35 * MIN)
    // Can't be shortened below what already elapsed (+1 min): no instant finish by accident.
    env.engine.setDuration(5)
    expect(env.engine.snapshot().remainingMs).toBe(1 * MIN)
    expect(env.sessions.list(0, env.now() + 1)[0]?.plannedMs).toBe(11 * MIN)
  })

  it('refuses to start a second session', async () => {
    const env = await setup()
    env.engine.start({ taskId: null, minutes: 25, profileId: null, music: false })
    expect(() => env.engine.start({ taskId: null, minutes: 25, profileId: null, music: false })).toThrow(/already in progress/)
  })

  it('recovers after a crash without crediting unknown time', async () => {
    const env = await setup()
    env.engine.start({ taskId: null, minutes: 25, profileId: null, music: false })
    env.advance(9 * MIN)
    env.engine.tick() // heartbeat at 9 min
    env.advance(30 * MIN) // app was dead for 30 minutes

    const revived = env.make()
    revived.restore()
    const snap = revived.snapshot()
    expect(snap.active?.timer.status).toBe('paused')
    expect(snap.elapsedMs).toBe(9 * MIN)
    expect(snap.recovery).toMatchObject({ policy: 'pause', elapsedMs: 9 * MIN })

    revived.recover('resume')
    env.advance(16 * MIN)
    revived.tick()
    expect(revived.hasActive()).toBe(false)
    const [rec] = env.sessions.list(0, env.now() + 1)
    expect(rec).toMatchObject({ outcome: 'completed', focusMs: 25 * MIN })
  })

  it('honours the "end" recovery policy', async () => {
    const env = await setup()
    env.settings.update({ recoveryPolicy: 'end' })
    env.engine.start({ taskId: null, minutes: 25, profileId: null, music: false })
    env.advance(5 * MIN)
    env.engine.tick()
    env.advance(60 * MIN)
    const revived = env.make()
    revived.restore()
    expect(revived.hasActive()).toBe(false)
    const [rec] = env.sessions.list(0, env.now() + 1)
    expect(rec).toMatchObject({ outcome: 'interrupted' })
    expect(rec!.focusMs).toBeLessThanOrEqual(5 * MIN)
  })

  it('a normal exit parks the session as paused and lifts restrictions', async () => {
    const env = await setup()
    env.engine.start({ taskId: null, minutes: 25, profileId: null, music: false })
    env.advance(3 * MIN)
    env.engine.shutdown()
    expect(env.blocker.status().running).toBe(false)
    const revived = env.make()
    env.advance(60 * MIN)
    revived.restore()
    expect(revived.snapshot().active?.timer.status).toBe('paused')
    expect(revived.snapshot().elapsedMs).toBe(3 * MIN)
  })

  it('does not count system sleep as focus time', async () => {
    const env = await setup()
    env.settings.update({ sleepBehavior: 'continue' })
    env.engine.start({ taskId: null, minutes: 25, profileId: null, music: false })
    env.advance(5 * MIN)
    env.engine.onSuspend()
    env.advance(10 * MIN)
    env.engine.onResume()
    env.advance(10 * MIN)
    env.engine.tick()
    expect(env.summaries[0]).toMatchObject({ outcome: 'completed', focusMs: 15 * MIN })
  })

  it('pauses on sleep by default', async () => {
    const env = await setup()
    env.engine.start({ taskId: null, minutes: 25, profileId: null, music: false })
    env.advance(5 * MIN)
    env.engine.onSuspend()
    env.advance(120 * MIN)
    env.engine.onResume()
    expect(env.engine.snapshot().active?.timer.status).toBe('paused')
    expect(env.engine.snapshot().elapsedMs).toBe(5 * MIN)
  })

  it('cycles to a long break after N focus sessions and auto-starts when enabled', async () => {
    const env = await setup()
    env.settings.update({ autoStartBreaks: true, autoStartFocus: true, sessionsBeforeLong: 2 })
    env.engine.start({ taskId: null, minutes: 1, profileId: null, music: false })
    const phases: string[] = []
    for (let i = 0; i < 4; i++) {
      env.advance(30 * MIN) // longer than any phase (focus defaults to 25 min after the first)
      env.engine.tick()
      phases.push(env.engine.snapshot().active?.timer.phase ?? 'none')
    }
    expect(phases).toEqual(['short_break', 'focus', 'long_break', 'focus'])
  })

  it('logs distractions from the blocker and counts them in the summary', async () => {
    const env = await setup()
    const steam = env.apps.add('Steam', 'C:\\Steam\\steam.exe', undefined, { skipFsCheck: true })
    const profile = env.profiles.list()[0]!
    env.profiles.save({ ...profile, blockedAppIds: [steam.id], allowedAppIds: [] })
    env.engine.start({ taskId: null, minutes: 25, profileId: profile.id, music: false })
    const sessionId = env.engine.snapshot().active!.sessionId
    env.blocker.emit('event', { sessionId, appName: 'Steam', exeName: 'steam.exe', action: 'closed', detail: 'x', occurredAt: env.now(), relaunch: false })
    env.engine.emergencyOverride()
    expect(env.engine.snapshot().active?.overrideUntil).toBeGreaterThan(env.now())
    env.engine.stop()
    expect(env.summaries[0]?.distractions).toBe(1)
    expect(env.sessions.distractions({ sessionId, limit: 10 }).map((d) => d.action).sort()).toEqual(['closed', 'override'])
    expect(env.notes.some((n) => n.startsWith('blockedApp:'))).toBe(true)
  })
})
