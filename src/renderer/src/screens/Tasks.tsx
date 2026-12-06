import { AnimatePresence, motion } from 'framer-motion'
import { Archive, CalendarClock, CalendarDays, CheckCircle2, Circle, CircleDot, Flag, FolderKanban, Inbox, ListTodo, Plus, Sun, Tag, Timer, Trash2, TriangleAlert, X, Zap } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { dayKey, startOfDay, addDays } from '@shared/stats'
import { formatDuration } from '@shared/timer'
import type { ChannelInput } from '@shared/ipc'
import type { Project, Task, TaskPriority, TaskStatus } from '@shared/types'
import { call } from '@/lib/api'
import { useAction, useLoad, useStore } from '@/lib/store'
import { Badge, Button, ConfirmDialog, cx, Dialog, EmptyState, Field, IconButton, Input, PageHeader, Segmented, Select, Skeleton, Textarea } from '@/components/ui'

type Filter = 'today' | 'priority' | 'overdue' | 'open' | 'completed' | 'archived' | `project:${number}`

const PRIORITY: Record<TaskPriority, { label: string; cls: string; rank: number }> = {
  urgent: { label: 'Urgent', cls: 'text-danger', rank: 0 },
  high: { label: 'High', cls: 'text-warn', rank: 1 },
  medium: { label: 'Medium', cls: 'text-muted', rank: 2 },
  low: { label: 'Low', cls: 'text-faint', rank: 3 }
}
const STATUS_LABEL: Record<TaskStatus, string> = { todo: 'To Do', in_progress: 'In Progress', completed: 'Completed', archived: 'Archived' }
const PROJECT_COLORS = ['#1DB954', '#8B5CF6', '#F59E0B', '#EF4444', '#06B6D4', '#EC4899', '#84CC16', '#F97316']

function isToday(t: Task, now: number) {
  const today = dayKey(now)
  return (
    t.status === 'in_progress' ||
    (t.plannedFor !== null && dayKey(t.plannedFor) <= today && t.status !== 'completed') ||
    (t.deadline !== null && t.deadline < addDays(startOfDay(now), 1) && t.status !== 'completed') ||
    (t.completedAt !== null && t.completedAt >= startOfDay(now))
  )
}

export function TasksScreen() {
  const { dataVersion, openSetup } = useStore()
  const run = useAction()
  const [filter, setFilter] = useState<Filter>('today')
  const [selected, setSelected] = useState<number | null>(null)
  const [quick, setQuick] = useState('')
  const [projectsOpen, setProjectsOpen] = useState(false)
  const [version, setVersion] = useState(0)
  const tasks = useLoad(() => call('tasks:list', { includeArchived: true }), [dataVersion, version])
  const projects = useLoad(() => call('projects:list'), [dataVersion, version])
  const reload = () => setVersion((v) => v + 1)
  const now = Date.now()

  const all = tasks.data ?? []
  const counts = useMemo(() => {
    const open = all.filter((t) => t.status === 'todo' || t.status === 'in_progress')
    return {
      today: all.filter((t) => isToday(t, now) && t.status !== 'archived').length,
      priority: open.filter((t) => t.priority === 'high' || t.priority === 'urgent').length,
      overdue: open.filter((t) => t.deadline !== null && t.deadline < now).length,
      open: open.length,
      completed: all.filter((t) => t.status === 'completed').length,
      archived: all.filter((t) => t.status === 'archived').length
    }
  }, [all, now])

  const visible = useMemo(() => {
    const open = (t: Task) => t.status === 'todo' || t.status === 'in_progress'
    let list: Task[]
    if (filter === 'today') list = all.filter((t) => isToday(t, now) && t.status !== 'archived')
    else if (filter === 'priority') list = all.filter((t) => open(t) && (t.priority === 'high' || t.priority === 'urgent'))
    else if (filter === 'overdue') list = all.filter((t) => open(t) && t.deadline !== null && t.deadline < now)
    else if (filter === 'open') list = all.filter(open)
    else if (filter === 'completed') list = all.filter((t) => t.status === 'completed')
    else if (filter === 'archived') list = all.filter((t) => t.status === 'archived')
    else {
      const pid = Number(filter.split(':')[1])
      list = all.filter((t) => t.projectId === pid && t.status !== 'archived')
    }
    return list
  }, [all, filter, now])

  const remaining = visible
    .filter((t) => t.status === 'todo' || t.status === 'in_progress')
    .reduce((sum, t) => sum + Math.max(0, (t.estimatedMin ?? 0) * 60_000 - t.actualMs), 0)

  const addQuick = async () => {
    const title = quick.trim()
    if (!title) return
    const pid = filter.startsWith('project:') ? Number(filter.split(':')[1]) : null
    const t = await run(() =>
      call('tasks:create', {
        title,
        projectId: pid,
        plannedFor: filter === 'today' ? startOfDay(Date.now()) : null,
        priority: filter === 'priority' ? 'high' : 'medium'
      })
    )
    if (t) {
      setQuick('')
      reload()
    }
  }

  const toggle = async (t: Task) => {
    await run(() => call('tasks:update', { id: t.id, patch: { status: t.status === 'completed' ? 'todo' : 'completed' } }))
    reload()
  }

  const projectMap = new Map((projects.data ?? []).map((p) => [p.id, p]))
  const filterTitle =
    filter.startsWith('project:') ? (projectMap.get(Number(filter.split(':')[1]))?.name ?? 'Project') : { today: 'Today', priority: 'Priority', overdue: 'Overdue', open: 'All open tasks', completed: 'Completed', archived: 'Archived' }[filter as Exclude<Filter, `project:${number}`>]

  return (
    <div className="h-full flex">
      <div className="w-[230px] shrink-0 border-r border-line p-4 space-y-5 overflow-y-auto">
        <div className="space-y-0.5">
          <FilterItem icon={<Sun className="size-4" />} label="Today" count={counts.today} active={filter === 'today'} onClick={() => setFilter('today')} />
          <FilterItem icon={<Flag className="size-4" />} label="Priority" count={counts.priority} active={filter === 'priority'} onClick={() => setFilter('priority')} />
          <FilterItem icon={<TriangleAlert className="size-4" />} label="Overdue" count={counts.overdue} active={filter === 'overdue'} onClick={() => setFilter('overdue')} tone={counts.overdue ? 'danger' : undefined} />
          <FilterItem icon={<Inbox className="size-4" />} label="All open" count={counts.open} active={filter === 'open'} onClick={() => setFilter('open')} />
          <FilterItem icon={<CheckCircle2 className="size-4" />} label="Completed" count={counts.completed} active={filter === 'completed'} onClick={() => setFilter('completed')} />
          <FilterItem icon={<Archive className="size-4" />} label="Archived" count={counts.archived} active={filter === 'archived'} onClick={() => setFilter('archived')} />
        </div>
        <div>
          <div className="flex items-center justify-between px-3 mb-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Projects</p>
            <button aria-label="Manage projects" onClick={() => setProjectsOpen(true)} className="text-muted hover:text-fg">
              <Plus className="size-4" />
            </button>
          </div>
          {(projects.data ?? []).map((p) => (
            <FilterItem key={p.id} icon={<span className="size-2.5 rounded-full" style={{ background: p.color }} />} label={p.name} count={p.taskCount} active={filter === `project:${p.id}`} onClick={() => setFilter(`project:${p.id}`)} />
          ))}
          {projects.data?.length === 0 && (
            <button onClick={() => setProjectsOpen(true)} className="px-3 text-[12px] text-faint hover:text-muted">
              Create your first project
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 min-w-0 overflow-y-auto">
        <div className="p-8 max-w-[1000px] mx-auto">
          <PageHeader
            title={filterTitle}
            subtitle={
              <span className="flex items-center gap-3">
                <span>{visible.length} tasks</span>
                {remaining > 0 && (
                  <span className="flex items-center gap-1">
                    <Timer className="size-3.5" /> {formatDuration(remaining)} estimated remaining
                  </span>
                )}
              </span>
            }
            actions={
              <Button variant="secondary" icon={<FolderKanban className="size-4" />} onClick={() => setProjectsOpen(true)}>
                Projects
              </Button>
            }
          />

          {filter !== 'archived' && filter !== 'completed' && (
            <div className="flex gap-2 mb-5">
              <div className="relative flex-1">
                <Plus className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
                <Input className="pl-9 h-11" placeholder={`Add a task${filter === 'today' ? ' for today' : ''} and press Enter`} value={quick} onChange={(e) => setQuick(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addQuick()} />
              </div>
              <Button size="lg" className="h-11" onClick={addQuick} disabled={!quick.trim()}>
                Add
              </Button>
            </div>
          )}

          {tasks.loading && !tasks.data ? (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-16" />
              ))}
            </div>
          ) : visible.length === 0 ? (
            <EmptyState icon={<ListTodo className="size-6" />} title={filter === 'overdue' ? 'Nothing overdue' : 'No tasks here yet'} body={filter === 'today' ? 'Add a task above, or plan existing tasks for today from their details.' : undefined} />
          ) : (
            <ul className="space-y-2">
              <AnimatePresence initial={false}>
                {visible.map((t) => (
                  <motion.li key={t.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }}>
                    <TaskRow task={t} project={t.projectId ? projectMap.get(t.projectId) : undefined} onToggle={() => toggle(t)} onOpen={() => setSelected(t.id)} selected={selected === t.id} />
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          )}
        </div>
      </div>

      <AnimatePresence>
        {selected !== null && all.find((t) => t.id === selected) && (
          <TaskDetail
            key={selected}
            task={all.find((t) => t.id === selected)!}
            projects={projects.data ?? []}
            onClose={() => setSelected(null)}
            onChanged={reload}
            onFocus={() => openSetup(true)}
          />
        )}
      </AnimatePresence>

      <ProjectsDialog open={projectsOpen} onClose={() => setProjectsOpen(false)} projects={projects.data ?? []} onChanged={reload} />
    </div>
  )
}

function FilterItem({ icon, label, count, active, onClick, tone }: { icon: React.ReactNode; label: string; count: number; active: boolean; onClick: () => void; tone?: 'danger' }) {
  return (
    <button onClick={onClick} className={cx('w-full h-9 px-3 rounded-xl flex items-center gap-2.5 text-[13px] font-semibold transition', active ? 'bg-card border border-line text-fg' : 'text-muted hover:text-fg hover:bg-card-2/60')}>
      <span className="w-4 grid place-items-center">{icon}</span>
      <span className="flex-1 text-left truncate">{label}</span>
      <span className={cx('text-[11px] tabular', tone === 'danger' ? 'text-danger' : 'text-faint')}>{count || ''}</span>
    </button>
  )
}

function TaskRow({ task: t, project, onToggle, onOpen, selected }: { task: Task; project?: Project; onToggle: () => void; onOpen: () => void; selected: boolean }) {
  const done = t.status === 'completed'
  const overdue = t.deadline !== null && t.deadline < Date.now() && !done && t.status !== 'archived'
  const est = t.estimatedMin ? t.estimatedMin * 60_000 : 0
  return (
    <div className={cx('group card px-4 py-3 flex items-center gap-3 cursor-pointer transition hover:border-line-strong', selected && 'border-accent/50')} onClick={onOpen} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen()}>
      <button
        aria-label={done ? 'Mark as not done' : 'Mark as done'}
        onClick={(e) => {
          e.stopPropagation()
          onToggle()
        }}
        className="text-muted hover:text-accent shrink-0"
      >
        {done ? <CheckCircle2 className="size-5 text-accent" /> : t.status === 'in_progress' ? <CircleDot className="size-5 text-accent" /> : <Circle className="size-5" />}
      </button>
      <div className="flex-1 min-w-0">
        <p className={cx('font-semibold truncate', done && 'line-through text-faint')}>{t.title}</p>
        <div className="flex items-center gap-3 text-[12px] text-muted mt-0.5">
          {project && (
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-full" style={{ background: project.color }} />
              {project.name}
            </span>
          )}
          {t.tags.slice(0, 3).map((tag) => (
            <span key={tag} className="flex items-center gap-1">
              <Tag className="size-3" />
              {tag}
            </span>
          ))}
          {t.deadline && (
            <span className={cx('flex items-center gap-1', overdue && 'text-danger')}>
              <CalendarClock className="size-3" />
              {new Date(t.deadline).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
        </div>
      </div>
      {t.priority !== 'medium' && <Flag className={cx('size-4 shrink-0', PRIORITY[t.priority].cls)} aria-label={`${PRIORITY[t.priority].label} priority`} />}
      <div className="w-28 shrink-0 text-right">
        <p className="text-[12px] tabular text-muted">
          {formatDuration(t.actualMs)}
          {est ? <span className="text-faint"> / {formatDuration(est)}</span> : null}
        </p>
        {est > 0 && (
          <div className="h-1 rounded-full bg-card-2 mt-1.5 overflow-hidden">
            <div className={cx('h-full rounded-full', t.actualMs > est ? 'bg-warn' : 'bg-accent')} style={{ width: `${Math.min(100, (t.actualMs / est) * 100)}%` }} />
          </div>
        )}
      </div>
    </div>
  )
}

function toLocalInput(ts: number | null): string {
  if (!ts) return ''
  const d = new Date(ts)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function TaskDetail({ task, projects, onClose, onChanged, onFocus }: { task: Task; projects: Project[]; onClose: () => void; onChanged: () => void; onFocus: () => void }) {
  const run = useAction()
  const { snapshot } = useStore()
  const [title, setTitle] = useState(task.title)
  const [description, setDescription] = useState(task.description)
  const [estimate, setEstimate] = useState(task.estimatedMin ? String(task.estimatedMin) : '')
  const [tags, setTags] = useState(task.tags.join(', '))
  const [confirmDelete, setConfirmDelete] = useState(false)
  const plannedToday = task.plannedFor !== null && dayKey(task.plannedFor) === dayKey(Date.now())

  useEffect(() => {
    setTitle(task.title)
    setDescription(task.description)
    setEstimate(task.estimatedMin ? String(task.estimatedMin) : '')
    setTags(task.tags.join(', '))
  }, [task.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (patch: ChannelInput<'tasks:update'>['patch']) => {
    const r = await run(() => call('tasks:update', { id: task.id, patch }))
    if (r) onChanged()
  }

  const commitText = () => {
    const patch: Record<string, unknown> = {}
    if (title.trim() && title.trim() !== task.title) patch.title = title.trim()
    if (description !== task.description) patch.description = description
    const est = estimate.trim() === '' ? null : Math.max(0, Math.round(Number(estimate)))
    if (est !== task.estimatedMin && (est === null || Number.isFinite(est))) patch.estimatedMin = est
    const tagList = tags.split(',').map((x) => x.trim()).filter(Boolean)
    if (tagList.join(',') !== task.tags.join(',')) patch.tags = tagList
    if (Object.keys(patch).length) void save(patch as never)
  }

  const isActiveTask = snapshot?.active?.taskId === task.id
  return (
    <motion.aside initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }} transition={{ type: 'spring', stiffness: 400, damping: 36 }} className="w-[420px] shrink-0 border-l border-line bg-bg-2 h-full overflow-y-auto" aria-label="Task details">
      <div className="p-6 space-y-5">
        <div className="flex items-center justify-between">
          <Badge tone={task.status === 'completed' ? 'accent' : task.status === 'in_progress' ? 'purple' : 'neutral'}>{STATUS_LABEL[task.status]}</Badge>
          <IconButton label="Close details" size="sm" onClick={onClose}>
            <X className="size-4" />
          </IconButton>
        </div>
        <input aria-label="Title" value={title} onChange={(e) => setTitle(e.target.value)} onBlur={commitText} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} className="w-full bg-transparent font-display text-[22px] font-semibold outline-none border-b border-transparent focus:border-line pb-1" />

        <div className="grid grid-cols-2 gap-3">
          <div className="surface p-3">
            <p className="text-[11px] text-muted font-semibold">Time spent</p>
            <p className="font-display text-[20px] font-semibold tabular">{formatDuration(task.actualMs)}</p>
          </div>
          <div className="surface p-3">
            <p className="text-[11px] text-muted font-semibold">Estimate</p>
            <p className="font-display text-[20px] font-semibold tabular">{task.estimatedMin ? formatDuration(task.estimatedMin * 60000) : '—'}</p>
          </div>
        </div>

        {task.status !== 'completed' && task.status !== 'archived' && !snapshot?.active && (
          <Button variant="primary" className="w-full" icon={<Zap className="size-4" />} onClick={onFocus}>
            Focus on this task
          </Button>
        )}

        <Field label="Status">
          <Select<TaskStatus> ariaLabel="Status" value={task.status} onChange={(v) => save({ status: v })} options={(Object.keys(STATUS_LABEL) as TaskStatus[]).map((s) => ({ value: s, label: STATUS_LABEL[s] }))} />
        </Field>
        <Field label="Priority">
          <Segmented<TaskPriority> size="sm" value={task.priority} onChange={(v) => save({ priority: v })} options={(['low', 'medium', 'high', 'urgent'] as TaskPriority[]).map((p) => ({ value: p, label: PRIORITY[p].label }))} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Estimate (minutes)">
            <Input type="number" min={0} max={10000} value={estimate} onChange={(e) => setEstimate(e.target.value)} onBlur={commitText} placeholder="e.g. 50" />
          </Field>
          <Field label="Project">
            <Select<string> ariaLabel="Project" value={task.projectId ? String(task.projectId) : ''} onChange={(v) => save({ projectId: v ? Number(v) : null })} options={[{ value: '', label: 'No project' }, ...projects.map((p) => ({ value: String(p.id), label: p.name }))]} />
          </Field>
        </div>
        <Field label="Deadline">
          <div className="flex gap-2">
            <Input type="datetime-local" value={toLocalInput(task.deadline)} onChange={(e) => save({ deadline: e.target.value ? new Date(e.target.value).getTime() : null })} />
            {task.deadline && (
              <IconButton label="Clear deadline" onClick={() => save({ deadline: null })}>
                <X className="size-4" />
              </IconButton>
            )}
          </div>
        </Field>
        <Button variant={plannedToday ? 'accent-soft' : 'secondary'} className="w-full" icon={<CalendarDays className="size-4" />} onClick={() => save({ plannedFor: plannedToday ? null : startOfDay(Date.now()) })}>
          {plannedToday ? 'Planned for today' : 'Plan for today'}
        </Button>
        <Field label="Tags" hint="Separate with commas">
          <Input value={tags} onChange={(e) => setTags(e.target.value)} onBlur={commitText} placeholder="writing, research" />
        </Field>
        <Field label="Description">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} onBlur={commitText} placeholder="Notes, links, acceptance criteria…" rows={5} />
        </Field>
        <p className="text-[12px] text-faint">
          Created {new Date(task.createdAt).toLocaleString()}
          {task.completedAt ? ` · Completed ${new Date(task.completedAt).toLocaleString()}` : ''}
        </p>
        <div className="flex gap-2 pt-2 border-t border-line">
          {task.status !== 'archived' ? (
            <Button variant="ghost" size="sm" icon={<Archive className="size-4" />} onClick={() => save({ status: 'archived' })}>
              Archive
            </Button>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => save({ status: 'todo' })}>
              Restore
            </Button>
          )}
          <Button variant="ghost" size="sm" className="text-danger hover:text-danger" icon={<Trash2 className="size-4" />} disabled={isActiveTask} onClick={() => setConfirmDelete(true)}>
            Delete
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={confirmDelete}
        title="Delete this task?"
        body={`"${task.title}" will be removed permanently. Recorded focus sessions are kept in your history.`}
        confirmLabel="Delete task"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          await run(() => call('tasks:delete', task.id))
          setConfirmDelete(false)
          onClose()
          onChanged()
        }}
      />
    </motion.aside>
  )
}

function ProjectsDialog({ open, onClose, projects, onChanged }: { open: boolean; onClose: () => void; projects: Project[]; onChanged: () => void }) {
  const run = useAction()
  const [name, setName] = useState('')
  const [color, setColor] = useState(PROJECT_COLORS[0]!)
  const [deleting, setDeleting] = useState<Project | null>(null)
  const create = async () => {
    if (!name.trim()) return
    const p = await run(() => call('projects:create', { name: name.trim(), color }))
    if (p) {
      setName('')
      setColor(PROJECT_COLORS[(projects.length + 1) % PROJECT_COLORS.length]!)
      onChanged()
    }
  }
  return (
    <Dialog open={open} onClose={onClose} title="Projects">
      <div className="space-y-4">
        <div className="flex gap-2">
          <Input placeholder="New project name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} />
          <Button onClick={create} disabled={!name.trim()} icon={<Plus className="size-4" />}>
            Create
          </Button>
        </div>
        <ColorPicker value={color} onChange={setColor} />
        <ul className="space-y-1.5">
          {projects.map((p) => (
            <ProjectRow key={p.id} project={p} onChanged={onChanged} onDelete={() => setDeleting(p)} />
          ))}
          {projects.length === 0 && <p className="text-muted text-[13px] text-center py-6">No projects yet. Projects group related tasks.</p>}
        </ul>
      </div>
      <ConfirmDialog
        open={!!deleting}
        title={`Delete "${deleting?.name}"?`}
        body="Tasks in this project are kept and become unassigned."
        confirmLabel="Delete project"
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await run(() => call('projects:delete', deleting.id))
          setDeleting(null)
          onChanged()
        }}
      />
    </Dialog>
  )
}

function ProjectRow({ project, onChanged, onDelete }: { project: Project; onChanged: () => void; onDelete: () => void }) {
  const run = useAction()
  const [name, setName] = useState(project.name)
  const save = async (patch: Partial<Pick<Project, 'name' | 'color'>>) => {
    const r = await run(() => call('projects:update', { id: project.id, name: patch.name ?? project.name, color: patch.color ?? project.color }))
    if (r) onChanged()
  }
  return (
    <li className="flex items-center gap-3 surface px-3 py-2">
      <select aria-label="Project colour" value={project.color} onChange={(e) => save({ color: e.target.value })} className="size-5 rounded-full appearance-none cursor-pointer border-2 border-line" style={{ background: project.color }}>
        {PROJECT_COLORS.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
      <input aria-label="Project name" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== project.name && save({ name: name.trim() })} className="flex-1 bg-transparent outline-none font-semibold" />
      <span className="text-[12px] text-faint">{project.taskCount} tasks</span>
      <IconButton label="Delete project" size="sm" onClick={onDelete}>
        <Trash2 className="size-3.5" />
      </IconButton>
    </li>
  )
}

function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex gap-2" role="radiogroup" aria-label="Colour">
      {PROJECT_COLORS.map((c) => (
        <button key={c} role="radio" aria-checked={value === c} aria-label={c} onClick={() => onChange(c)} className={cx('size-7 rounded-full border-2 transition', value === c ? 'border-fg scale-110' : 'border-transparent')} style={{ background: c }} />
      ))}
    </div>
  )
}
