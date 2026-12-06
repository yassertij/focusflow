import { describe, expect, it } from 'vitest'
import { addDays, computeStats, computeStreak, rangeFor, startOfDay, toCsv } from '@shared/stats'
import type { FocusSessionRecord } from '@shared/types'

const MIN = 60_000
const day = startOfDay(new Date(2026, 9, 14, 12).getTime()) // Wed 14 Oct 2026, local

function rec(over: Partial<FocusSessionRecord>): FocusSessionRecord {
  return { id: 1, phase: 'focus', outcome: 'completed', plannedMs: 25 * MIN, focusMs: 25 * MIN, startedAt: day + 9 * 3_600_000, endedAt: null, taskId: null, taskTitle: null, profileId: null, profileName: null, distractions: 0, ...over }
}

describe('statistics', () => {
  it('separates completed from interrupted time and ignores breaks', () => {
    const range = rangeFor('day', day + 1000)
    const st = computeStats(
      [
        rec({ id: 1 }),
        rec({ id: 2, outcome: 'interrupted', focusMs: 10 * MIN }),
        rec({ id: 3, phase: 'short_break', focusMs: 5 * MIN }),
        rec({ id: 4, outcome: 'active' }),
        rec({ id: 5, startedAt: day - 1000 })
      ],
      [{ completedAt: day + 5000 }, { completedAt: day - 5000 }],
      [{ appName: 'Steam', occurredAt: day + 1, action: 'closed' }, { appName: 'Emergency override', occurredAt: day + 2, action: 'override' }],
      range
    )
    expect(st.focusMs).toBe(25 * MIN)
    expect(st.interruptedMs).toBe(10 * MIN)
    expect(st.completedSessions).toBe(1)
    expect(st.interruptedSessions).toBe(1)
    expect(st.completionRate).toBe(0.5)
    expect(st.tasksCompleted).toBe(1)
    expect(st.distractions).toBe(1)
    expect(st.byHour[9]?.focusMs).toBe(25 * MIN)
  })

  it('builds a 7-day weekly series starting Monday', () => {
    const range = rangeFor('week', day)
    expect(new Date(range.from).getDay()).toBe(1)
    const st = computeStats([rec({})], [], [], range)
    expect(st.byDay).toHaveLength(7)
    expect(st.byDay.reduce((a, d) => a + d.focusMs, 0)).toBe(25 * MIN)
  })

  it('computes streaks that may end yesterday', () => {
    const starts = [day, addDays(day, -1), addDays(day, -2), addDays(day, -4)]
    expect(computeStreak(starts, day + 3_600_000)).toBe(3)
    expect(computeStreak(starts, addDays(day, 1) + 1000)).toBe(3)
    expect(computeStreak(starts, addDays(day, 2) + 1000)).toBe(0)
  })

  it('escapes CSV and neutralises formula injection', () => {
    const csv = toCsv(['a', 'b'], [['=SUM(A1)', 'x, "y"']])
    expect(csv).toBe('a,b\r\n\'=SUM(A1),"x, ""y"""\r\n')
  })
})
