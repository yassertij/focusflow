import type { z } from 'zod'
import type { taskInput } from '@shared/ipc'
import type { Project, Task, TaskPriority, TaskStatus } from '@shared/types'
import type { Db } from '../db/database'

type TaskInput = z.output<typeof taskInput>

interface TaskRow {
  id: number
  title: string
  description: string
  status: TaskStatus
  priority: TaskPriority
  estimated_min: number | null
  actual_ms: number
  created_at: number
  updated_at: number
  completed_at: number | null
  deadline: number | null
  planned_for: number | null
  project_id: number | null
  tags: string | null
}

const SELECT = `
  SELECT t.*, (SELECT group_concat(g.name, char(31)) FROM task_tags tt JOIN tags g ON g.id = tt.tag_id WHERE tt.task_id = t.id) AS tags
  FROM tasks t`

function toTask(r: TaskRow): Task {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    status: r.status,
    priority: r.priority,
    estimatedMin: r.estimated_min,
    actualMs: r.actual_ms,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    completedAt: r.completed_at,
    deadline: r.deadline,
    plannedFor: r.planned_for,
    projectId: r.project_id,
    tags: r.tags ? r.tags.split('\x1f').sort() : []
  }
}

export class TaskRepo {
  constructor(private readonly db: Db) {}

  list(includeArchived = false): Task[] {
    const where = includeArchived ? '' : `WHERE t.status != 'archived'`
    return this.db
      .all<TaskRow>(`${SELECT} ${where} ORDER BY CASE t.status WHEN 'in_progress' THEN 0 WHEN 'todo' THEN 1 WHEN 'completed' THEN 2 ELSE 3 END,
        CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, coalesce(t.deadline, 9e15), t.created_at DESC`)
      .map(toTask)
  }

  get(id: number): Task | null {
    const r = this.db.get<TaskRow>(`${SELECT} WHERE t.id = ?`, [id])
    return r ? toTask(r) : null
  }

  create(input: TaskInput, now = Date.now()): Task {
    return this.db.tx(() => {
      const status = input.status ?? 'todo'
      const { lastId } = this.db.run(
        `INSERT INTO tasks (title, description, status, priority, estimated_min, created_at, updated_at, completed_at, deadline, planned_for, project_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          input.title,
          input.description ?? '',
          status,
          input.priority ?? 'medium',
          input.estimatedMin ?? null,
          now,
          now,
          status === 'completed' ? now : null,
          input.deadline ?? null,
          input.plannedFor ?? null,
          input.projectId ?? null
        ]
      )
      if (input.tags) this.setTags(lastId, input.tags)
      return this.get(lastId)!
    })
  }

  update(id: number, patch: Partial<TaskInput>, now = Date.now()): Task {
    return this.db.tx(() => {
      const existing = this.get(id)
      if (!existing) throw new Error('Task not found')
      const sets: string[] = []
      const params: (string | number | null)[] = []
      const set = (col: string, v: string | number | null) => {
        sets.push(`${col} = ?`)
        params.push(v)
      }
      if (patch.title !== undefined) set('title', patch.title)
      if (patch.description !== undefined) set('description', patch.description)
      if (patch.priority !== undefined) set('priority', patch.priority)
      if (patch.estimatedMin !== undefined) set('estimated_min', patch.estimatedMin)
      if (patch.deadline !== undefined) set('deadline', patch.deadline)
      if (patch.plannedFor !== undefined) set('planned_for', patch.plannedFor)
      if (patch.projectId !== undefined) set('project_id', patch.projectId)
      if (patch.status !== undefined && patch.status !== existing.status) {
        set('status', patch.status)
        if (patch.status === 'completed') set('completed_at', now)
        else if (existing.status === 'completed') set('completed_at', null)
      }
      set('updated_at', now)
      this.db.run(`UPDATE tasks SET ${sets.join(', ')} WHERE id = ?`, [...params, id])
      if (patch.tags) this.setTags(id, patch.tags)
      return this.get(id)!
    })
  }

  delete(id: number) {
    this.db.run('DELETE FROM tasks WHERE id = ?', [id])
    this.db.run('DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM task_tags)')
  }

  private setTags(taskId: number, tags: string[]) {
    this.db.run('DELETE FROM task_tags WHERE task_id = ?', [taskId])
    for (const name of [...new Set(tags.map((t) => t.trim()).filter(Boolean))]) {
      this.db.run('INSERT OR IGNORE INTO tags (name) VALUES (?)', [name])
      const tag = this.db.get<{ id: number }>('SELECT id FROM tags WHERE name = ? COLLATE NOCASE', [name])!
      this.db.run('INSERT OR IGNORE INTO task_tags (task_id, tag_id) VALUES (?, ?)', [taskId, tag.id])
    }
    this.db.run('DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM task_tags)')
  }

  tags(): string[] {
    return this.db.all<{ name: string }>('SELECT name FROM tags ORDER BY name COLLATE NOCASE').map((r) => r.name)
  }

  /**
   * Actual time is always derived from recorded focus sessions, so pausing,
   * resuming, crashing or re-finalising a session can never double count.
   */
  recomputeActual(taskId: number) {
    this.db.run(
      `UPDATE tasks SET actual_ms = (
         SELECT coalesce(sum(focus_ms), 0) FROM focus_sessions
         WHERE task_id = ? AND phase = 'focus' AND outcome != 'active'
       ) WHERE id = ?`,
      [taskId, taskId]
    )
  }

  dueSoon(now: number, withinMs: number): Task[] {
    return this.db
      .all<TaskRow>(`${SELECT} WHERE t.status IN ('todo','in_progress') AND t.deadline IS NOT NULL AND t.deadline BETWEEN ? AND ?`, [now, now + withinMs])
      .map(toTask)
  }

  completedBetween(from: number, to: number): number {
    return this.db.get<{ n: number }>('SELECT count(*) AS n FROM tasks WHERE completed_at >= ? AND completed_at < ?', [from, to])?.n ?? 0
  }

  allCompletedTimes(): { completedAt: number | null }[] {
    return this.db.all<{ completedAt: number | null }>('SELECT completed_at AS completedAt FROM tasks WHERE completed_at IS NOT NULL')
  }
}

export class ProjectRepo {
  constructor(private readonly db: Db) {}

  list(): Project[] {
    return this.db.all<Project>(
      `SELECT p.id, p.name, p.color, p.created_at AS createdAt,
        (SELECT count(*) FROM tasks t WHERE t.project_id = p.id AND t.status != 'archived') AS taskCount
       FROM projects p ORDER BY p.name COLLATE NOCASE`
    )
  }

  create(name: string, color: string): Project {
    const { lastId } = this.db.run('INSERT INTO projects (name, color, created_at) VALUES (?, ?, ?)', [name, color, Date.now()])
    return this.list().find((p) => p.id === lastId)!
  }

  update(id: number, name: string, color: string): Project {
    this.db.run('UPDATE projects SET name = ?, color = ? WHERE id = ?', [name, color, id])
    const p = this.list().find((x) => x.id === id)
    if (!p) throw new Error('Project not found')
    return p
  }

  delete(id: number) {
    this.db.run('DELETE FROM projects WHERE id = ?', [id])
  }
}
