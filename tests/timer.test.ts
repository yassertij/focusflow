import { describe, expect, it } from 'vitest'
import * as T from '@shared/timer'

const MIN = 60_000

describe('timer math', () => {
  it('derives remaining time from timestamps, not ticks', () => {
    const t = T.createTimer('focus', 25 * MIN, 1_000)
    expect(T.remainingMs(t, 1_000)).toBe(25 * MIN)
    expect(T.remainingMs(t, 1_000 + 10 * MIN)).toBe(15 * MIN)
    // A late or skipped tick changes nothing: the answer depends only on "now".
    expect(T.remainingMs(t, 1_000 + 24 * MIN + 59_999)).toBe(1)
    expect(T.remainingMs(t, 1_000 + 30 * MIN)).toBe(0)
    expect(T.isExpired(t, 1_000 + 25 * MIN)).toBe(true)
  })

  it('pauses and resumes without counting paused time', () => {
    let t = T.createTimer('focus', 25 * MIN, 0)
    t = T.pause(t, 5 * MIN)
    expect(t.status).toBe('paused')
    expect(T.elapsedMs(t, 60 * MIN)).toBe(5 * MIN) // frozen while paused
    t = T.resume(t, 60 * MIN)
    expect(T.elapsedMs(t, 62 * MIN)).toBe(7 * MIN)
    expect(T.remainingMs(t, 62 * MIN)).toBe(18 * MIN)
  })

  it('ignores double pause / double resume', () => {
    let t = T.createTimer('focus', 10 * MIN, 0)
    t = T.pause(t, MIN)
    const again = T.pause(t, 5 * MIN)
    expect(again).toBe(t)
    t = T.resume(t, 2 * MIN)
    expect(T.resume(t, 3 * MIN)).toBe(t)
    expect(T.elapsedMs(t, 3 * MIN)).toBe(2 * MIN)
  })

  it('never reports more elapsed than planned', () => {
    const t = T.createTimer('focus', MIN, 0)
    expect(T.elapsedMs(t, 99 * MIN)).toBe(MIN)
    expect(T.progress(t, 99 * MIN)).toBe(1)
  })

  it('pause-on-sleep freezes the timer at the moment of sleep', () => {
    const t = T.createTimer('focus', 25 * MIN, 0)
    const after = T.applySleep(t, 10 * MIN, 50 * MIN, 'pause')
    expect(after.status).toBe('paused')
    expect(T.elapsedMs(after, 50 * MIN)).toBe(10 * MIN)
    expect(T.creditedMs(after, 50 * MIN)).toBe(10 * MIN)
  })

  it('continue-on-sleep keeps the countdown but never credits sleep as focus', () => {
    const t = T.createTimer('focus', 25 * MIN, 0)
    const after = T.applySleep(t, 10 * MIN, 15 * MIN, 'continue')
    expect(after.status).toBe('running')
    expect(T.remainingMs(after, 15 * MIN)).toBe(10 * MIN)
    expect(T.creditedMs(after, 15 * MIN)).toBe(10 * MIN)
    expect(T.creditedMs(after, 25 * MIN)).toBe(20 * MIN)
  })

  it('caps excluded sleep at the end of the planned window', () => {
    const t = T.createTimer('focus', 25 * MIN, 0)
    const after = T.applySleep(t, 20 * MIN, 120 * MIN, 'continue')
    expect(after.excludedMs).toBe(5 * MIN)
    expect(T.creditedMs(after, 120 * MIN)).toBe(20 * MIN)
  })

  it('recovers from a crash using the last heartbeat only', () => {
    const t = T.createTimer('focus', 25 * MIN, 0)
    // Crashed after heartbeat at 8 min, relaunched at 40 min.
    const paused = T.recoverTimer(t, 8 * MIN, 40 * MIN, 'pause')
    expect(paused.status).toBe('paused')
    expect(T.elapsedMs(paused, 40 * MIN)).toBe(8 * MIN)

    const resumed = T.recoverTimer(t, 8 * MIN, 40 * MIN, 'resume')
    expect(resumed.status).toBe('running')
    expect(T.remainingMs(resumed, 41 * MIN)).toBe(16 * MIN)

    const ended = T.recoverTimer(t, 8 * MIN, 40 * MIN, 'end')
    expect(ended.status).toBe('completed')
    expect(T.elapsedMs(ended, 40 * MIN)).toBe(8 * MIN)
  })

  it('picks a long break after N focus sessions', () => {
    expect(T.nextPhase('focus', 1, 4)).toBe('short_break')
    expect(T.nextPhase('focus', 3, 4)).toBe('short_break')
    expect(T.nextPhase('focus', 4, 4)).toBe('long_break')
    expect(T.nextPhase('focus', 8, 4)).toBe('long_break')
    expect(T.nextPhase('short_break', 2, 4)).toBe('focus')
  })

  it('formats clocks and durations', () => {
    expect(T.formatClock(25 * MIN)).toBe('25:00')
    expect(T.formatClock(61_001)).toBe('01:02')
    expect(T.formatClock(90 * MIN)).toBe('1:30:00')
    expect(T.formatDuration(95 * MIN)).toBe('1h 35m')
    expect(T.formatDuration(0)).toBe('0m')
  })
})
