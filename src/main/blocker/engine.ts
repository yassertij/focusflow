import { EventEmitter } from 'node:events'
import { findViolations, groupByApp, type RuleSet, type RunningProcess } from '@shared/blocking-rules'
import type { AppEntry, BlockerStatus, BlockingMode, DistractionEvent } from '@shared/types'

/** Lists running processes. Windows implementation lives in ./windows.ts. */
export interface ProcessSource {
  readonly kind: BlockerStatus['scanner']
  list(): Promise<RunningProcess[]>
  dispose(): void
}

/** Closes processes. `force` = terminate, otherwise ask the window to close. */
export interface Enforcer {
  close(pids: number[], force: boolean): Promise<{ ok: boolean; error?: string }>
}

export interface BlockerConfig {
  sessionId: number | null
  mode: BlockingMode
  rules: RuleSet
}

export type BlockEvent = Omit<DistractionEvent, 'id'> & { relaunch: boolean }

interface Tracked {
  firstSeen: number
  closeRequestedAt: number | null
  lastLogged: number
  failed: boolean
  gone: boolean
}

const LOG_THROTTLE_MS = 15_000

/**
 * The blocking engine. It only knows about processes, rules and time, so it is
 * fully unit-testable with fake sources. It never holds state outside this
 * process: if FocusFlow exits or crashes, enforcement stops with it.
 */
export class BlockerEngine extends EventEmitter {
  private config: BlockerConfig | null = null
  private timer: NodeJS.Timeout | null = null
  private tracked = new Map<number, Tracked>()
  private overrideUntil: number | null = null
  private lastError: string | null = null
  private restricted: AppEntry[] = []
  private scanning = false

  constructor(
    private source: ProcessSource | null,
    private enforcer: Enforcer | null,
    private readonly opts: { graceMs?: number; now?: () => number; intervalMs?: (mode: BlockingMode) => number; immediate?: boolean } = {}
  ) {
    super()
  }

  /** Plug in the platform scanner once it is ready (it starts asynchronously). */
  attach(source: ProcessSource | null, enforcer: Enforcer | null) {
    this.source = source
    this.enforcer = enforcer
    if (this.config) this.start(this.config)
    else this.emitStatus()
  }

  async listRunning(): Promise<RunningProcess[]> {
    return this.source ? this.source.list() : []
  }

  private now() {
    return this.opts.now ? this.opts.now() : Date.now()
  }

  get available() {
    return this.source !== null && this.enforcer !== null
  }

  start(config: BlockerConfig) {
    this.stop()
    if (config.mode === 'off' || config.rules.blocked.length === 0) {
      this.config = config.mode === 'off' ? null : config
      this.restricted = config.mode === 'off' ? [] : config.rules.blocked
      this.emitStatus()
      return
    }
    this.config = config
    this.restricted = config.rules.blocked
    this.tracked.clear()
    if (!this.available) {
      this.lastError = 'Process monitoring is unavailable on this system, so apps cannot be blocked.'
      this.emitStatus()
      return
    }
    const interval = this.opts.intervalMs?.(config.mode) ?? (config.mode === 'strict' ? 1000 : 2000)
    if (this.opts.immediate !== false) void this.tick()
    this.timer = setInterval(() => void this.tick(), interval)
    this.emitStatus()
  }

  stop() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.config = null
    this.restricted = []
    this.tracked.clear()
    this.overrideUntil = null
    this.emitStatus()
  }

  setOverride(until: number | null) {
    this.overrideUntil = until
    this.emitStatus()
  }

  status(): BlockerStatus {
    return {
      available: this.available,
      running: this.timer !== null,
      mode: this.config?.mode ?? 'off',
      restricted: this.restricted.map((a) => ({ name: a.name, exeName: a.exeName })),
      overrideUntil: this.overrideUntil && this.overrideUntil > this.now() ? this.overrideUntil : null,
      lastError: this.lastError,
      scanner: this.source?.kind ?? 'none'
    }
  }

  private emitStatus() {
    this.emit('status', this.status())
  }

  /** One scan + enforcement pass. Public for tests. */
  async tick(): Promise<void> {
    const cfg = this.config
    if (!cfg || !this.source || this.scanning) return
    this.scanning = true
    try {
      const procs = await this.source.list()
      if (this.config !== cfg) return
      if (this.lastError) {
        this.lastError = null
        this.emitStatus()
      }
      await this.enforce(cfg, procs)
    } catch (err) {
      this.lastError = `Process scan failed: ${(err as Error).message}`
      this.emitStatus()
    } finally {
      this.scanning = false
    }
  }

  private async enforce(cfg: BlockerConfig, procs: RunningProcess[]) {
    const now = this.now()
    const groups = groupByApp(findViolations(procs, cfg.rules))
    const seen = new Set(groups.map((g) => g.app.id))

    // Apps that disappeared: remember they were gone, so a reappearance is a relaunch.
    for (const [appId, t] of this.tracked) if (!seen.has(appId)) t.gone = true

    const overridden = this.overrideUntil !== null && this.overrideUntil > now
    for (const { app, pids } of groups) {
      let t = this.tracked.get(app.id)
      const relaunch = !!t?.gone
      if (!t || t.gone) {
        t = { firstSeen: now, closeRequestedAt: null, lastLogged: t?.lastLogged ?? Number.NEGATIVE_INFINITY, failed: false, gone: false }
        this.tracked.set(app.id, t)
      }
      if (overridden) continue

      const shouldLog = now - t.lastLogged >= LOG_THROTTLE_MS || relaunch
      const log = (action: BlockEvent['action'], detail: string) => {
        if (!shouldLog && action !== 'failed' && action !== 'force_closed') return
        t!.lastLogged = now
        this.emit('event', {
          sessionId: cfg.sessionId,
          appName: app.name,
          exeName: app.exeName,
          action,
          detail,
          occurredAt: now,
          relaunch
        } satisfies BlockEvent)
      }

      if (cfg.mode === 'warn') {
        log('warned', relaunch ? 'Reopened during a focus session' : 'Opened during a focus session')
        continue
      }
      if (t.failed) continue

      const graceMs = this.opts.graceMs ?? 6000
      const force = cfg.mode === 'strict' || (t.closeRequestedAt !== null && now - t.closeRequestedAt >= graceMs)
      if (!force && t.closeRequestedAt !== null) continue // waiting for a polite close

      const res = await this.enforcer!.close(pids, force)
      if (!res.ok) {
        t.failed = true
        log('failed', res.error ?? 'Could not close the application.')
        continue
      }
      if (force) log('force_closed', relaunch ? 'Relaunch attempt blocked' : 'Closed (did not exit on request)')
      else {
        t.closeRequestedAt = now
        log('closed', relaunch ? 'Relaunch attempt blocked' : 'Asked to close')
      }
    }
  }

  dispose() {
    this.stop()
    this.source?.dispose()
  }
}
