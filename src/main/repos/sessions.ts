import type { ActiveSession, DistractionEvent, FocusSessionRecord, Phase, SessionOutcome } from '@shared/types'
import type { Db } from '../db/database'

interface SessionRow {
  id: number
  phase: Phase
  outcome: SessionOutcome | 'active'
  planned_ms: number
  focus_ms: number
  started_at: number
  ended_at: number | null
  task_id: number | null
  task_title: string | null
  profile_id: number | null
  profile_name: string | null
  state_json: string | null
  last_heartbeat: number | null
  distractions: number
}

const toRecord = (r: SessionRow): FocusSessionRecord => ({
  id: r.id,
  phase: r.phase,
  outcome: r.outcome,
  plannedMs: r.planned_ms,
  focusMs: r.focus_ms,
  startedAt: r.started_at,
  endedAt: r.ended_at,
  taskId: r.task_id,
  taskTitle: r.task_title,
  profileId: r.profile_id,
  profileName: r.profile_name,
  distractions: r.distractions
})

const SELECT = `SELECT s.*, (SELECT count(*) FROM distraction_events d WHERE d.session_id = s.id AND d.action != 'override') AS distractions FROM focus_sessions s`

export class SessionRepo {
  constructor(private readonly db: Db) {}

  insertActive(a: Omit<ActiveSession, 'sessionId'>): number {
    return this.db.run(
      `INSERT INTO focus_sessions (phase, outcome, planned_ms, started_at, task_id, task_title, profile_id, profile_name, blocking_mode, cycle_index, state_json, last_heartbeat)
       VALUES (?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        a.timer.phase,
        a.timer.plannedMs,
        a.timer.startedAt,
        a.taskId,
        a.taskTitle,
        a.profileId,
        a.profileName,
        a.blockingMode,
        a.cycleIndex,
        JSON.stringify(a),
        a.lastHeartbeat
      ]
    ).lastId
  }

  saveActive(a: ActiveSession) {
    this.db.run('UPDATE focus_sessions SET state_json = ?, last_heartbeat = ? WHERE id = ? AND outcome = \'active\'', [
      JSON.stringify(a),
      a.lastHeartbeat,
      a.sessionId
    ])
  }

  updatePlanned(id: number, plannedMs: number) {
    this.db.run(`UPDATE focus_sessions SET planned_ms = ? WHERE id = ? AND outcome = 'active'`, [plannedMs, id])
  }

  loadActive(): ActiveSession | null {
    const r = this.db.get<SessionRow>(`SELECT * , 0 AS distractions FROM focus_sessions WHERE outcome = 'active' ORDER BY id DESC LIMIT 1`)
    if (!r?.state_json) return null
    try {
      const parsed = JSON.parse(r.state_json) as ActiveSession
      return { ...parsed, sessionId: r.id, lastHeartbeat: r.last_heartbeat ?? parsed.lastHeartbeat }
    } catch {
      // Unreadable state: close it out rather than block the app forever.
      this.db.run(`UPDATE focus_sessions SET outcome = 'abandoned', ended_at = coalesce(last_heartbeat, started_at), state_json = NULL WHERE id = ?`, [r.id])
      return null
    }
  }

  /** Close a session exactly once. Returns false if it was already closed. */
  finalize(id: number, outcome: SessionOutcome, focusMs: number, endedAt: number): boolean {
    const { changes } = this.db.run(
      `UPDATE focus_sessions SET outcome = ?, focus_ms = ?, ended_at = ?, state_json = NULL WHERE id = ? AND outcome = 'active'`,
      [outcome, Math.max(0, Math.round(focusMs)), endedAt, id]
    )
    return changes > 0
  }

  get(id: number): FocusSessionRecord | null {
    const r = this.db.get<SessionRow>(`${SELECT} WHERE s.id = ?`, [id])
    return r ? toRecord(r) : null
  }

  list(from: number, to: number, limit = 1000): FocusSessionRecord[] {
    return this.db.all<SessionRow>(`${SELECT} WHERE s.started_at >= ? AND s.started_at < ? ORDER BY s.started_at DESC LIMIT ?`, [from, to, limit]).map(toRecord)
  }

  completedFocusStarts(since: number): number[] {
    return this.db
      .all<{ started_at: number }>(`SELECT started_at FROM focus_sessions WHERE phase = 'focus' AND outcome = 'completed' AND started_at >= ?`, [since])
      .map((r) => r.started_at)
  }

  delete(id: number) {
    this.db.run(`DELETE FROM focus_sessions WHERE id = ? AND outcome != 'active'`, [id])
  }

  logDistraction(e: Omit<DistractionEvent, 'id'>): number {
    return this.db.run('INSERT INTO distraction_events (session_id, app_name, exe_name, action, detail, occurred_at) VALUES (?, ?, ?, ?, ?, ?)', [
      e.sessionId,
      e.appName,
      e.exeName,
      e.action,
      e.detail,
      e.occurredAt
    ]).lastId
  }

  distractions(opts: { sessionId?: number; from?: number; to?: number; limit?: number }): DistractionEvent[] {
    const where: string[] = []
    const params: number[] = []
    if (opts.sessionId) {
      where.push('session_id = ?')
      params.push(opts.sessionId)
    }
    if (opts.from !== undefined) {
      where.push('occurred_at >= ?')
      params.push(opts.from)
    }
    if (opts.to !== undefined) {
      where.push('occurred_at < ?')
      params.push(opts.to)
    }
    return this.db.all<DistractionEvent>(
      `SELECT id, session_id AS sessionId, app_name AS appName, exe_name AS exeName, action, detail, occurred_at AS occurredAt
       FROM distraction_events ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY occurred_at DESC LIMIT ?`,
      [...params, opts.limit ?? 500]
    )
  }
}
