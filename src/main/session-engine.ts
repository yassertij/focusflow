import { EventEmitter } from 'node:events'
import * as T from '@shared/timer'
import { startOfDay } from '@shared/stats'
import type { ActiveSession, BlockingMode, FocusProfile, Phase, RecoveryInfo, SessionOutcome, SessionSnapshot, SessionSummary, Settings } from '@shared/types'
import type { BlockerEngine, BlockEvent } from './blocker/engine'
import type { AppRepo, ProfileRepo } from './repos/profiles'
import type { SessionRepo } from './repos/sessions'
import type { TaskRepo } from './repos/tasks'

export interface Notifier {
  notify(kind: 'sessionStart' | 'sessionEnd' | 'breakStart' | 'breakEnd' | 'blockedApp', title: string, body: string, profile: FocusProfile | null): void
}

export interface MusicHooks {
  onFocusStart(profile: FocusProfile | null): Promise<string | null>
  onBreakStart(): Promise<void>
}

export interface EngineDeps {
  sessions: SessionRepo
  tasks: TaskRepo
  profiles: ProfileRepo
  apps: AppRepo
  blocker: BlockerEngine
  settings: () => Settings
  notifier: Notifier
  music: MusicHooks
  selfPids: () => Set<number>
  now?: () => number
}

export interface StartOptions {
  phase?: Phase
  taskId: number | null
  minutes: number
  profileId: number | null
  music: boolean
}

const HEARTBEAT_MS = 10_000

/**
 * Owns the one active session. All timing is timestamp-based (see shared/timer)
 * and the full state is persisted on every transition plus a heartbeat, so a
 * crash loses at most HEARTBEAT_MS of uncredited time — never invents any.
 */
export class SessionEngine extends EventEmitter {
  private active: ActiveSession | null = null
  private recovery: RecoveryInfo | null = null
  private ticker: NodeJS.Timeout | null = null
  private lastHeartbeatWrite = 0
  private tasksCompletedDuring = 0
  private sleptAt: number | null = null

  constructor(private readonly d: EngineDeps) {
    super()
    d.blocker.on('event', (e: BlockEvent) => this.onBlockEvent(e))
  }

  private now() {
    return this.d.now ? this.d.now() : Date.now()
  }

  // ── lifecycle ────────────────────────────────────────────────────────────

  /** Restore persisted state after launch. Call once before start(). */
  restore() {
    const saved = this.d.sessions.loadActive()
    if (!saved) return
    const now = this.now()
    const policy = this.d.profiles.get(saved.profileId ?? -1)?.recoveryPolicy ?? this.d.settings().recoveryPolicy
    const wasRunning = saved.timer.status === 'running'
    const timer = T.recoverTimer(saved.timer, saved.lastHeartbeat, now, policy)
    this.active = { ...saved, timer, overrideUntil: null, lastHeartbeat: now }

    if (timer.status === 'completed' || T.remainingMs(timer, now) === 0) {
      // Either the policy says end, or the countdown had already finished before the crash.
      const outcome: SessionOutcome = T.remainingMs(timer, now) === 0 && policy !== 'end' ? 'completed' : 'interrupted'
      this.finalize(outcome, false)
      return
    }
    this.persist(true)
    if (wasRunning || timer.status === 'paused') {
      this.recovery = {
        sessionId: saved.sessionId,
        phase: timer.phase,
        taskTitle: saved.taskTitle,
        elapsedMs: T.elapsedMs(timer, now),
        plannedMs: timer.plannedMs,
        lastHeartbeat: saved.lastHeartbeat,
        policy
      }
    }
    if (timer.status === 'running') this.activateRestrictions()
  }

  startTicker() {
    if (this.ticker) return
    this.ticker = setInterval(() => this.tick(), 500)
  }

  stopTicker() {
    if (this.ticker) clearInterval(this.ticker)
    this.ticker = null
  }

  tick() {
    const a = this.active
    if (!a) return
    const now = this.now()
    if (T.isExpired(a.timer, now)) {
      this.finalize('completed', true)
      return
    }
    if (a.overrideUntil && a.overrideUntil <= now) {
      a.overrideUntil = null
      this.d.blocker.setOverride(null)
      this.emitChanged()
    }
    if (now - this.lastHeartbeatWrite >= HEARTBEAT_MS && a.timer.status === 'running') this.persist(true)
  }

  // ── commands ────────────────────────────────────────────────────────────

  snapshot(): SessionSnapshot {
    const now = this.now()
    const a = this.active
    const todayFocus = this.d.sessions
      .list(startOfDay(now), now + 1, 500)
      .filter((s) => s.phase === 'focus' && s.outcome === 'completed')
      .reduce((sum, s) => sum + s.focusMs, 0)
    return {
      active: a ? { ...a, timer: { ...a.timer } } : null,
      remainingMs: a ? T.remainingMs(a.timer, now) : 0,
      elapsedMs: a ? T.elapsedMs(a.timer, now) : 0,
      progress: a ? T.progress(a.timer, now) : 0,
      now,
      completedFocusToday: todayFocus,
      recovery: this.recovery
    }
  }

  start(opts: StartOptions): SessionSnapshot {
    if (this.active) throw new Error('A session is already in progress. Stop it before starting a new one.')
    const now = this.now()
    const phase = opts.phase ?? 'focus'
    const profile = opts.profileId ? this.d.profiles.get(opts.profileId) : null
    if (opts.profileId && !profile) throw new Error('The selected focus profile no longer exists.')
    const task = opts.taskId ? this.d.tasks.get(opts.taskId) : null
    if (opts.taskId && !task) throw new Error('The selected task no longer exists.')
    if (task && phase === 'focus' && task.status === 'todo') this.d.tasks.update(task.id, { status: 'in_progress' }, now)

    const settings = this.d.settings()
    const blockingMode: BlockingMode = phase === 'focus' ? (profile?.blockingMode ?? 'off') : 'off'
    const base: Omit<ActiveSession, 'sessionId'> = {
      timer: T.createTimer(phase, opts.minutes * 60_000, now),
      taskId: task?.id ?? null,
      taskTitle: task?.title ?? null,
      profileId: profile?.id ?? null,
      profileName: profile?.name ?? null,
      blockingMode,
      musicEnabled: opts.music,
      cycleIndex: this.nextCycleIndex ?? 0,
      sessionsBeforeLong: profile?.sessionsBeforeLong ?? settings.sessionsBeforeLong,
      overrideUntil: null,
      distractions: 0,
      lastHeartbeat: now
    }
    this.nextCycleIndex = null
    const sessionId = this.d.sessions.insertActive(base)
    this.active = { ...base, sessionId }
    this.recovery = null
    this.tasksCompletedDuring = 0
    this.lastHeartbeatWrite = now
    this.activateRestrictions()

    if (phase === 'focus') {
      this.d.notifier.notify('sessionStart', 'Focus session started', `${opts.minutes} min${task ? ` · ${task.title}` : ''}`, profile)
      if (opts.music) {
        void this.d.music.onFocusStart(profile).then((err) => {
          if (err) this.emit('warning', { title: 'Music did not start', message: err })
        })
      }
    } else {
      this.d.notifier.notify('breakStart', phase === 'long_break' ? 'Long break' : 'Short break', `Step away for ${opts.minutes} min.`, profile)
      void this.d.music.onBreakStart()
    }
    this.emitChanged()
    return this.snapshot()
  }

  /** Cycle position carried from a finished focus session into the next one. */
  private nextCycleIndex: number | null = null

  pause(): SessionSnapshot {
    const a = this.requireActive()
    a.timer = T.pause(a.timer, this.now())
    this.d.blocker.stop()
    this.recovery = null
    this.persist(true)
    this.emitChanged()
    return this.snapshot()
  }

  resume(): SessionSnapshot {
    const a = this.requireActive()
    a.timer = T.resume(a.timer, this.now())
    this.recovery = null
    this.activateRestrictions()
    this.persist(true)
    this.emitChanged()
    return this.snapshot()
  }

  stop(): SessionSnapshot {
    this.requireActive()
    this.finalize('interrupted', true)
    return this.snapshot()
  }

  restart(): SessionSnapshot {
    const a = this.requireActive()
    const opts: StartOptions = {
      phase: a.timer.phase,
      taskId: a.taskId,
      minutes: Math.round(a.timer.plannedMs / 60_000),
      profileId: a.profileId,
      music: false
    }
    const cycle = a.cycleIndex
    this.finalize('interrupted', false)
    this.nextCycleIndex = cycle
    return this.start(opts)
  }

  recover(action: 'resume' | 'pause' | 'end'): SessionSnapshot {
    const a = this.requireActive()
    this.recovery = null
    if (action === 'end') {
      this.finalize('interrupted', true)
      return this.snapshot()
    }
    if (action === 'resume' && a.timer.status === 'paused') return this.resume()
    if (action === 'pause' && a.timer.status === 'running') return this.pause()
    this.emitChanged()
    return this.snapshot()
  }

  /** Temporarily lift app restrictions without ending the session. */
  emergencyOverride(): SessionSnapshot {
    const a = this.requireActive()
    const now = this.now()
    a.overrideUntil = now + this.d.settings().emergencyOverrideMin * 60_000
    this.d.blocker.setOverride(a.overrideUntil)
    this.d.sessions.logDistraction({
      sessionId: a.sessionId,
      appName: 'Emergency override',
      exeName: '',
      action: 'override',
      detail: `Restrictions lifted for ${this.d.settings().emergencyOverrideMin} min`,
      occurredAt: now
    })
    this.persist(true)
    this.emitChanged()
    return this.snapshot()
  }

  /**
   * Change the planned length of the running session. Never shortens it below
   * what has already elapsed plus one minute, so it can't end instantly by accident.
   */
  setDuration(minutes: number): SessionSnapshot {
    const a = this.requireActive()
    const now = this.now()
    const planned = Math.max(Math.round(minutes) * 60_000, T.elapsedMs(a.timer, now) + 60_000)
    a.timer = { ...a.timer, plannedMs: planned }
    this.d.sessions.updatePlanned(a.sessionId, planned)
    this.persist(true)
    this.emitChanged()
    return this.snapshot()
  }

  completeCurrentTask(): SessionSnapshot {
    const a = this.requireActive()
    if (!a.taskId) throw new Error('This session has no task attached.')
    this.d.tasks.update(a.taskId, { status: 'completed' }, this.now())
    this.tasksCompletedDuring++
    this.emitChanged()
    return this.snapshot()
  }

  // ── power events ────────────────────────────────────────────────────────

  onSuspend() {
    this.sleptAt = this.now()
    if (this.active) this.persist(true)
  }

  onResume() {
    const a = this.active
    const sleptAt = this.sleptAt
    this.sleptAt = null
    if (!a || sleptAt === null) return
    const now = this.now()
    const behavior = this.d.settings().sleepBehavior
    const wasRunning = a.timer.status === 'running'
    a.timer = T.applySleep(a.timer, sleptAt, now, behavior)
    if (wasRunning && a.timer.status === 'paused') this.d.blocker.stop()
    this.persist(true)
    this.tick()
    this.emitChanged()
  }

  /** Normal app exit: lift restrictions and park a running session as paused. */
  shutdown() {
    this.stopTicker()
    this.d.blocker.stop()
    const a = this.active
    if (a && a.timer.status === 'running') a.timer = T.pause(a.timer, this.now())
    if (a) this.persist(true)
  }

  hasActive() {
    return this.active !== null
  }

  // ── internals ───────────────────────────────────────────────────────────

  private requireActive(): ActiveSession {
    if (!this.active) throw new Error('No session is running.')
    return this.active
  }

  private activateRestrictions() {
    const a = this.active
    if (!a || a.timer.status !== 'running' || a.timer.phase !== 'focus' || a.blockingMode === 'off') {
      this.d.blocker.stop()
      return
    }
    const profile = a.profileId ? this.d.profiles.get(a.profileId) : null
    this.d.blocker.start({
      sessionId: a.sessionId,
      mode: a.blockingMode,
      rules: {
        blocked: this.d.apps.byIds(profile?.blockedAppIds ?? []),
        allowed: this.d.apps.byIds(profile?.allowedAppIds ?? []),
        allowSpotify: profile?.allowSpotify ?? true,
        selfPids: this.d.selfPids()
      }
    })
    if (a.overrideUntil && a.overrideUntil > this.now()) this.d.blocker.setOverride(a.overrideUntil)
  }

  private persist(heartbeat: boolean) {
    const a = this.active
    if (!a) return
    const now = this.now()
    if (heartbeat) {
      a.lastHeartbeat = now
      this.lastHeartbeatWrite = now
    }
    this.d.sessions.saveActive(a)
  }

  private finalize(outcome: SessionOutcome, notify: boolean) {
    const a = this.active
    if (!a) return
    const now = this.now()
    const timer = T.finish(a.timer, now)
    const credited = a.timer.phase === 'focus' ? T.creditedMs(timer, now) : T.elapsedMs(timer, now)
    const endedAt = now
    this.d.blocker.stop()
    const closed = this.d.sessions.finalize(a.sessionId, outcome, credited, endedAt)
    if (closed && a.taskId) this.d.tasks.recomputeActual(a.taskId)
    this.active = null
    this.recovery = null

    const completedInCycle = a.timer.phase === 'focus' && outcome === 'completed' ? a.cycleIndex + 1 : a.cycleIndex
    const next = outcome === 'completed' ? T.nextPhase(a.timer.phase, completedInCycle, a.sessionsBeforeLong) : 'focus'
    // After a long break the cycle starts over; otherwise carry the count forward.
    this.nextCycleIndex = a.timer.phase === 'long_break' ? 0 : completedInCycle

    const summary: SessionSummary = {
      sessionId: a.sessionId,
      phase: a.timer.phase,
      outcome,
      plannedMs: a.timer.plannedMs,
      focusMs: credited,
      taskId: a.taskId,
      taskTitle: a.taskTitle,
      profileId: a.profileId,
      distractions: this.d.sessions.distractions({ sessionId: a.sessionId, limit: 1000 }).filter((e) => e.action !== 'override').length,
      tasksCompletedDuring: this.tasksCompletedDuring,
      startedAt: a.timer.startedAt,
      endedAt,
      nextPhase: next
    }
    const profile = a.profileId ? this.d.profiles.get(a.profileId) : null
    if (notify) {
      if (a.timer.phase === 'focus')
        this.d.notifier.notify(
          'sessionEnd',
          outcome === 'completed' ? 'Focus session complete' : 'Focus session stopped',
          `${T.formatDuration(credited)} of focus${a.taskTitle ? ` on ${a.taskTitle}` : ''}.`,
          profile
        )
      else this.d.notifier.notify('breakEnd', 'Break is over', 'Ready for the next focus session?', profile)
    }
    this.emit('summary', summary)
    this.emitChanged()

    // Optional automatic transitions.
    const s = this.d.settings()
    if (outcome !== 'completed') return
    const auto = a.timer.phase === 'focus' ? s.autoStartBreaks : s.autoStartFocus
    if (!auto) return
    const minutes =
      next === 'focus'
        ? (profile?.focusMin ?? s.defaultFocusMin)
        : next === 'long_break'
          ? (profile?.longBreakMin ?? s.longBreakMin)
          : (profile?.shortBreakMin ?? s.shortBreakMin)
    try {
      this.start({ phase: next, taskId: a.taskId, minutes, profileId: a.profileId, music: a.musicEnabled && next === 'focus' })
    } catch {
      /* the user can start manually */
    }
  }

  private onBlockEvent(e: BlockEvent) {
    const a = this.active
    this.d.sessions.logDistraction({
      sessionId: e.sessionId,
      appName: e.appName,
      exeName: e.exeName,
      action: e.action,
      detail: e.detail,
      occurredAt: e.occurredAt
    })
    if (a && a.sessionId === e.sessionId && e.action !== 'failed') a.distractions++
    const profile = a?.profileId ? this.d.profiles.get(a.profileId) : null
    const body =
      e.action === 'failed'
        ? `${e.appName}: ${e.detail}`
        : e.action === 'warned'
          ? `${e.appName} is on your block list for this focus session.`
          : `${e.appName} was closed — it is blocked during this focus session${a?.profileName ? ` (${a.profileName})` : ''}.`
    this.d.notifier.notify('blockedApp', e.relaunch ? `${e.appName} blocked again` : `${e.appName} is blocked`, body, profile)
    this.emit('blocked', { appName: e.appName, action: e.action, at: e.occurredAt })
    this.emitChanged()
  }

  private emitChanged() {
    this.emit('changed', this.snapshot())
  }
}
