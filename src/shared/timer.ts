import type { Phase, TimerState } from './types'

// Pure timer math. All values are derived from wall-clock timestamps so the
// countdown stays exact no matter how irregularly the UI ticks, while the
// window is minimized, or across a restart.

export function createTimer(phase: Phase, plannedMs: number, now: number): TimerState {
  return {
    phase,
    status: 'running',
    plannedMs: Math.max(1000, Math.round(plannedMs)),
    accumulatedMs: 0,
    runStartedAt: now,
    excludedMs: 0,
    startedAt: now
  }
}

/** Countdown elapsed time (what the ring and clock show). */
export function elapsedMs(t: TimerState, now: number): number {
  const live = t.runStartedAt !== null ? Math.max(0, now - t.runStartedAt) : 0
  return Math.min(t.plannedMs, t.accumulatedMs + live)
}

export function remainingMs(t: TimerState, now: number): number {
  return Math.max(0, t.plannedMs - elapsedMs(t, now))
}

export function progress(t: TimerState, now: number): number {
  return t.plannedMs === 0 ? 1 : elapsedMs(t, now) / t.plannedMs
}

/** Time that genuinely counts as focus: elapsed minus any sleep gap. */
export function creditedMs(t: TimerState, now: number): number {
  return Math.max(0, elapsedMs(t, now) - t.excludedMs)
}

export function isExpired(t: TimerState, now: number): boolean {
  return t.status === 'running' && remainingMs(t, now) === 0
}

export function pause(t: TimerState, now: number): TimerState {
  if (t.status !== 'running' || t.runStartedAt === null) return t
  return { ...t, status: 'paused', accumulatedMs: elapsedMs(t, now), runStartedAt: null }
}

export function resume(t: TimerState, now: number): TimerState {
  if (t.status !== 'paused') return t
  return { ...t, status: 'running', runStartedAt: now }
}

/** Freeze the timer at a given moment (completion or stop). */
export function finish(t: TimerState, now: number): TimerState {
  return { ...t, status: 'completed', accumulatedMs: elapsedMs(t, now), runStartedAt: null }
}

/**
 * Apply a system sleep gap [sleptAt, wokeAt].
 * - 'pause': the timer is paused as of sleptAt, nothing during sleep counts.
 * - 'continue': the countdown keeps its wall-clock end time, but the slept
 *   interval is recorded as excluded so it is never credited as focus.
 */
export function applySleep(
  t: TimerState,
  sleptAt: number,
  wokeAt: number,
  behavior: 'pause' | 'continue'
): TimerState {
  if (t.status !== 'running' || t.runStartedAt === null) return t
  const gapStart = Math.max(sleptAt, t.runStartedAt)
  if (wokeAt <= gapStart) return t
  if (behavior === 'pause') return pause(t, gapStart)
  // Only the part of the gap that falls inside the planned window counts.
  const elapsedAtSleep = elapsedMs(t, gapStart)
  const elapsedAtWake = elapsedMs(t, wokeAt)
  return { ...t, excludedMs: t.excludedMs + Math.max(0, elapsedAtWake - elapsedAtSleep) }
}

/**
 * Recover a timer after a crash or restart. Everything after the last
 * heartbeat is unknown, so it is never credited: the timer is frozen at the
 * heartbeat, then the policy decides whether it resumes from there.
 */
export function recoverTimer(
  t: TimerState,
  lastHeartbeat: number,
  now: number,
  policy: 'pause' | 'resume' | 'end'
): TimerState {
  const frozen = t.status === 'running' ? pause(t, Math.min(lastHeartbeat, now)) : t
  if (policy === 'resume' && frozen.status === 'paused') return resume(frozen, now)
  if (policy === 'end') return finish(frozen, Math.min(lastHeartbeat, now))
  return frozen
}

export function nextPhase(current: Phase, completedFocusInCycle: number, sessionsBeforeLong: number): Phase {
  if (current !== 'focus') return 'focus'
  return completedFocusInCycle > 0 && completedFocusInCycle % Math.max(1, sessionsBeforeLong) === 0
    ? 'long_break'
    : 'short_break'
}

export function formatClock(ms: number): string {
  const total = Math.ceil(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

export function formatDuration(ms: number): string {
  const totalMin = Math.round(ms / 60000)
  if (totalMin < 1) return ms > 0 ? '<1m' : '0m'
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  if (h === 0) return `${m}m`
  return m === 0 ? `${h}h` : `${h}h ${m}m`
}

export const PRESETS = [
  { id: 'pomodoro', label: 'Pomodoro', minutes: 25 },
  { id: 'short', label: 'Short Focus', minutes: 45 },
  { id: 'deep', label: 'Deep Work', minutes: 60 },
  { id: 'extended', label: 'Extended Focus', minutes: 90 }
] as const

export const PHASE_LABEL: Record<Phase, string> = {
  focus: 'Focus',
  short_break: 'Short Break',
  long_break: 'Long Break'
}
