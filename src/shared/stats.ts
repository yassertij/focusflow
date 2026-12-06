import type { DistractionEvent, FocusSessionRecord, StatsRange, StatsResult, Task } from './types'

// Statistics are computed in JS with the machine's local time zone so "today",
// weekdays and hours match what the user sees on their clock.

export function startOfDay(ts: number): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export function startOfWeek(ts: number): number {
  const d = new Date(startOfDay(ts))
  const offset = (d.getDay() + 6) % 7 // Monday first
  d.setDate(d.getDate() - offset)
  return d.getTime()
}

export function startOfMonth(ts: number): number {
  const d = new Date(startOfDay(ts))
  d.setDate(1)
  return d.getTime()
}

export function addDays(ts: number, days: number): number {
  const d = new Date(ts)
  d.setDate(d.getDate() + days)
  return d.getTime()
}

export function dayKey(ts: number): string {
  const d = new Date(ts)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function rangeFor(kind: 'day' | 'week' | 'month', now: number): StatsRange {
  if (kind === 'day') return { from: startOfDay(now), to: addDays(startOfDay(now), 1) }
  if (kind === 'week') return { from: startOfWeek(now), to: addDays(startOfWeek(now), 7) }
  const from = startOfMonth(now)
  const end = new Date(from)
  end.setMonth(end.getMonth() + 1)
  return { from, to: end.getTime() }
}

export function computeStats(
  sessions: FocusSessionRecord[],
  tasks: Pick<Task, 'completedAt'>[],
  distractions: Pick<DistractionEvent, 'appName' | 'occurredAt' | 'action'>[],
  range: StatsRange
): StatsResult {
  const inRange = (ts: number | null) => ts !== null && ts >= range.from && ts < range.to
  const focus = sessions.filter((s) => s.phase === 'focus' && s.outcome !== 'active' && inRange(s.startedAt))
  const completed = focus.filter((s) => s.outcome === 'completed')
  const interrupted = focus.filter((s) => s.outcome !== 'completed')

  const focusMs = completed.reduce((a, s) => a + s.focusMs, 0)
  const interruptedMs = interrupted.reduce((a, s) => a + s.focusMs, 0)

  const byHour = Array.from({ length: 24 }, (_, hour) => ({ hour, focusMs: 0 }))
  for (const s of completed) {
    const slot = byHour[new Date(s.startedAt).getHours()]
    if (slot) slot.focusMs += s.focusMs
  }

  const byDay: StatsResult['byDay'] = []
  const days = Math.min(62, Math.max(1, Math.round((range.to - range.from) / 86_400_000)))
  const dayIndex = new Map<string, StatsResult['byDay'][number]>()
  for (let i = 0; i < days; i++) {
    const ts = addDays(range.from, i)
    const entry = {
      date: dayKey(ts),
      label: new Date(ts).toLocaleDateString(undefined, days <= 7 ? { weekday: 'short' } : { day: 'numeric' }),
      focusMs: 0,
      interruptedMs: 0,
      sessions: 0
    }
    byDay.push(entry)
    dayIndex.set(entry.date, entry)
  }
  for (const s of focus) {
    const e = dayIndex.get(dayKey(s.startedAt))
    if (!e) continue
    if (s.outcome === 'completed') {
      e.focusMs += s.focusMs
      e.sessions += 1
    } else e.interruptedMs += s.focusMs
  }

  const taskTotals = new Map<number, { taskId: number; title: string; focusMs: number }>()
  for (const s of focus) {
    if (s.taskId === null) continue
    const t = taskTotals.get(s.taskId) ?? { taskId: s.taskId, title: s.taskTitle ?? 'Untitled', focusMs: 0 }
    t.focusMs += s.focusMs
    taskTotals.set(s.taskId, t)
  }

  const distractionCounts = new Map<string, number>()
  const rangeDistractions = distractions.filter((d) => inRange(d.occurredAt) && d.action !== 'override')
  for (const d of rangeDistractions) distractionCounts.set(d.appName, (distractionCounts.get(d.appName) ?? 0) + 1)

  const finished = completed.length + interrupted.length
  return {
    focusMs,
    interruptedMs,
    completedSessions: completed.length,
    interruptedSessions: interrupted.length,
    averageSessionMs: completed.length ? Math.round(focusMs / completed.length) : 0,
    completionRate: finished ? completed.length / finished : 0,
    tasksCompleted: tasks.filter((t) => inRange(t.completedAt)).length,
    distractions: rangeDistractions.length,
    byHour,
    byDay,
    topTasks: [...taskTotals.values()].sort((a, b) => b.focusMs - a.focusMs).slice(0, 5),
    topDistractions: [...distractionCounts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5)
  }
}

/** Consecutive days (ending today or yesterday) with at least one completed focus session. */
export function computeStreak(completedFocusStarts: number[], now: number): number {
  const days = new Set(completedFocusStarts.map(dayKey))
  let cursor = startOfDay(now)
  if (!days.has(dayKey(cursor))) cursor = addDays(cursor, -1)
  let streak = 0
  while (days.has(dayKey(cursor))) {
    streak++
    cursor = addDays(cursor, -1)
  }
  return streak
}

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v)
  // Neutralise spreadsheet formula injection and quote when needed.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'
}
