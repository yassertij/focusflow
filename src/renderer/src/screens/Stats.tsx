import { BarChart3, CheckCircle2, Clock, Download, Gauge, ShieldBan, Table2, Target, Timer } from 'lucide-react'
import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatDuration } from '@shared/timer'
import { call } from '@/lib/api'
import { useAction, useLoad, useStore } from '@/lib/store'
import { Button, Card, cx, EmptyState, PageHeader, SectionTitle, Segmented, Skeleton } from '@/components/ui'
import { StatTile } from '@/components/visuals'

type Kind = 'day' | 'week' | 'month'

function ChartTooltip({ active, payload, label, unit = 'min' }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string; unit?: string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="card px-3 py-2 text-[12px]" style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)' }}>
      <p className="font-semibold mb-1">{label}</p>
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-2 text-muted">
          <span className="size-2 rounded-sm" style={{ background: p.color }} />
          {p.name}: <span className="text-fg font-semibold tabular">{p.value} {unit}</span>
        </p>
      ))}
    </div>
  )
}

export function StatsScreen() {
  const { dataVersion } = useStore()
  const run = useAction()
  const [kind, setKind] = useState<Kind>('week')
  const [table, setTable] = useState(false)
  const stats = useLoad(() => call('stats:get', { kind }), [kind, dataVersion])
  const s = stats.data

  const series = (s?.byDay ?? []).map((d) => ({ label: d.label, Completed: Math.round(d.focusMs / 60000), Interrupted: Math.round(d.interruptedMs / 60000), sessions: d.sessions }))
  const hours = (s?.byHour ?? []).filter((h) => h.hour >= 5 || h.focusMs > 0).map((h) => ({ label: `${String(h.hour).padStart(2, '0')}:00`, Focus: Math.round(h.focusMs / 60000) }))
  const best = s?.byHour.reduce((a, b) => (b.focusMs > a.focusMs ? b : a), { hour: -1, focusMs: 0 })
  const exportCsv = async (k: 'sessions' | 'tasks' | 'stats') => {
    const r = await run(() => call('export:csv', k))
    if (r?.saved) await run(async () => r, `Exported to ${r.path}`)
  }

  const axis = { stroke: 'var(--faint)', fontSize: 11, tickLine: false, axisLine: false }

  return (
    <div className="p-8 max-w-[1400px] mx-auto space-y-6">
      <PageHeader
        title="Statistics"
        subtitle="Only completed sessions count as focus time. Interrupted time is shown separately."
        actions={
          <>
            <Segmented value={kind} onChange={setKind} options={[{ value: 'day', label: 'Today' }, { value: 'week', label: 'This week' }, { value: 'month', label: 'This month' }]} />
            <Button icon={<Download className="size-4" />} onClick={() => exportCsv('stats')}>
              Export CSV
            </Button>
          </>
        }
      />

      {stats.loading && !s ? (
        <div className="grid grid-cols-4 gap-5">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      ) : stats.error ? (
        <EmptyState icon={<BarChart3 className="size-6" />} title="Statistics unavailable" body={stats.error} />
      ) : s ? (
        <>
          <div className="grid grid-cols-4 max-[1100px]:grid-cols-2 gap-5">
            <StatTile label="Focus time" value={formatDuration(s.focusMs)} sub={s.interruptedMs ? `+ ${formatDuration(s.interruptedMs)} interrupted` : 'From completed sessions'} icon={<Timer className="size-4" />} tone="accent" />
            <StatTile label="Completed sessions" value={s.completedSessions} sub={`${s.interruptedSessions} interrupted`} icon={<Target className="size-4" />} tone="purple" />
            <StatTile label="Completion rate" value={`${Math.round(s.completionRate * 100)}%`} sub="Completed ÷ all finished sessions" icon={<Gauge className="size-4" />} />
            <StatTile label="Average session" value={formatDuration(s.averageSessionMs)} sub="Completed sessions" icon={<Clock className="size-4" />} />
            <StatTile label="Tasks completed" value={s.tasksCompleted} icon={<CheckCircle2 className="size-4" />} />
            <StatTile label="Distractions caught" value={s.distractions} sub="Blocked app launches" icon={<ShieldBan className="size-4" />} tone="warn" />
            <StatTile label="Most productive hour" value={best && best.hour >= 0 ? `${String(best.hour).padStart(2, '0')}:00` : '—'} sub={best && best.hour >= 0 ? formatDuration(best.focusMs) : 'Not enough data yet'} icon={<BarChart3 className="size-4" />} />
            <StatTile label="Top task" value={<span className="text-[18px] block truncate">{s.topTasks[0]?.title ?? '—'}</span>} sub={s.topTasks[0] ? formatDuration(s.topTasks[0].focusMs) : undefined} />
          </div>

          <Card className="p-6">
            <SectionTitle
              action={
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-4 text-[12px] text-muted" aria-label="Legend">
                    <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-accent" /> Completed</span>
                    <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: 'var(--border-strong)' }} /> Interrupted</span>
                  </div>
                  <Button variant="ghost" size="sm" icon={<Table2 className="size-4" />} onClick={() => setTable((t) => !t)} aria-pressed={table}>
                    {table ? 'Chart' : 'Table'}
                  </Button>
                </div>
              }
            >
              {kind === 'day' ? 'Today' : kind === 'week' ? 'Focus by day' : 'Focus by day this month'}
            </SectionTitle>
            {table ? (
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="text-left text-muted text-[11px] uppercase tracking-wider border-b border-line">
                    <th className="py-2">Day</th>
                    <th className="py-2 text-right">Completed (min)</th>
                    <th className="py-2 text-right">Interrupted (min)</th>
                    <th className="py-2 text-right">Sessions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line tabular">
                  {series.map((d, i) => (
                    <tr key={i}>
                      <td className="py-1.5">{s.byDay[i]?.date}</td>
                      <td className="py-1.5 text-right">{d.Completed}</td>
                      <td className="py-1.5 text-right">{d.Interrupted}</td>
                      <td className="py-1.5 text-right">{d.sessions}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="h-72">
                <ResponsiveContainer>
                  <BarChart data={series} barCategoryGap={kind === 'month' ? '20%' : '38%'}>
                    <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="0" />
                    <XAxis dataKey="label" {...axis} />
                    <YAxis {...axis} width={40} tickFormatter={(v: number) => `${v}m`} />
                    <Tooltip cursor={{ fill: 'var(--card-2)' }} content={<ChartTooltip />} />
                    <Bar dataKey="Completed" stackId="a" fill="var(--accent)" stroke="var(--card)" strokeWidth={2} radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Interrupted" stackId="a" fill="var(--border-strong)" stroke="var(--card)" strokeWidth={2} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <div className="grid grid-cols-[1.4fr_1fr] max-[1100px]:grid-cols-1 gap-5">
            <Card className="p-6">
              <SectionTitle>Most productive hours</SectionTitle>
              {hours.some((h) => h.Focus > 0) ? (
                <div className="h-56">
                  <ResponsiveContainer>
                    <BarChart data={hours} barCategoryGap="25%">
                      <CartesianGrid vertical={false} stroke="var(--border)" />
                      <XAxis dataKey="label" {...axis} interval={2} />
                      <YAxis {...axis} width={40} tickFormatter={(v: number) => `${v}m`} />
                      <Tooltip cursor={{ fill: 'var(--card-2)' }} content={<ChartTooltip />} />
                      <Bar dataKey="Focus" fill="var(--accent)" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyState icon={<Clock className="size-6" />} title="No completed sessions in this period" />
              )}
            </Card>
            <Card className="p-6 space-y-6">
              <div>
                <SectionTitle>Time by task</SectionTitle>
                {s.topTasks.length ? (
                  <ul className="space-y-2.5">
                    {s.topTasks.map((t) => (
                      <li key={t.taskId}>
                        <div className="flex justify-between text-[13px] mb-1">
                          <span className="truncate pr-3">{t.title}</span>
                          <span className="tabular text-muted">{formatDuration(t.focusMs)}</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-card-2 overflow-hidden">
                          <div className="h-full rounded-full bg-accent" style={{ width: `${(t.focusMs / (s.topTasks[0]?.focusMs || 1)) * 100}%` }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] text-muted">Attach tasks to sessions to see where your time goes.</p>
                )}
              </div>
              <div>
                <SectionTitle>Top distractions</SectionTitle>
                {s.topDistractions.length ? (
                  <ul className="space-y-1.5 text-[13px]">
                    {s.topDistractions.map((d) => (
                      <li key={d.name} className="flex justify-between">
                        <span>{d.name}</span>
                        <span className={cx('tabular font-semibold')}>{d.count}×</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] text-muted">No blocked launches in this period.</p>
                )}
              </div>
            </Card>
          </div>

          <div className="flex gap-2">
            <Button variant="ghost" icon={<Download className="size-4" />} onClick={() => exportCsv('sessions')}>
              Export all sessions
            </Button>
            <Button variant="ghost" icon={<Download className="size-4" />} onClick={() => exportCsv('tasks')}>
              Export tasks
            </Button>
          </div>
        </>
      ) : null}
    </div>
  )
}
