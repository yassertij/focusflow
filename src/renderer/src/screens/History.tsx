import { ChevronDown, Coffee, History, Trash2, Zap } from 'lucide-react'
import { useMemo, useState } from 'react'
import { addDays, dayKey, startOfDay } from '@shared/stats'
import { formatDuration, PHASE_LABEL } from '@shared/timer'
import type { FocusSessionRecord } from '@shared/types'
import { call } from '@/lib/api'
import { useAction, useLoad, useStore } from '@/lib/store'
import { Badge, Button, Card, ConfirmDialog, cx, EmptyState, IconButton, PageHeader, Segmented, Skeleton } from '@/components/ui'

const RANGES = { 7: 'Last 7 days', 30: 'Last 30 days', 90: 'Last 90 days', 3650: 'All time' } as const

export function HistoryScreen() {
  const { dataVersion } = useStore()
  const run = useAction()
  const [days, setDays] = useState<keyof typeof RANGES>(7)
  const [kind, setKind] = useState<'all' | 'focus' | 'breaks'>('focus')
  const [v, setV] = useState(0)
  const [deleting, setDeleting] = useState<FocusSessionRecord | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const from = addDays(startOfDay(Date.now()), -days + 1)
  const list = useLoad(() => call('history:list', { from, to: Date.now() + 1, limit: 2000 }), [days, dataVersion, v])

  const groups = useMemo(() => {
    const rows = (list.data ?? []).filter((r) => r.outcome !== 'active' && (kind === 'all' || (kind === 'focus' ? r.phase === 'focus' : r.phase !== 'focus')))
    const map = new Map<string, FocusSessionRecord[]>()
    for (const r of rows) {
      const k = dayKey(r.startedAt)
      map.set(k, [...(map.get(k) ?? []), r])
    }
    return [...map.entries()]
  }, [list.data, kind])

  return (
    <div className="p-8 max-w-[1100px] mx-auto">
      <PageHeader
        title="Session history"
        subtitle="Every focus session and break, exactly as recorded."
        actions={
          <>
            <Segmented size="sm" value={kind} onChange={setKind} options={[{ value: 'focus', label: 'Focus' }, { value: 'breaks', label: 'Breaks' }, { value: 'all', label: 'All' }]} />
            <Segmented size="sm" value={days} onChange={setDays} options={(Object.keys(RANGES) as unknown as (keyof typeof RANGES)[]).map((k) => ({ value: Number(k) as keyof typeof RANGES, label: RANGES[k].replace('Last ', '') }))} />
          </>
        }
      />
      {list.loading && !list.data ? (
        <div className="space-y-3">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      ) : groups.length === 0 ? (
        <EmptyState icon={<History className="size-6" />} title="No sessions in this period" body="Completed and interrupted sessions appear here after they finish." />
      ) : (
        <div className="space-y-6">
          {groups.map(([day, rows]) => {
            const total = rows.filter((r) => r.phase === 'focus' && r.outcome === 'completed').reduce((a, r) => a + r.focusMs, 0)
            return (
              <section key={day}>
                <div className="flex items-baseline justify-between mb-2 px-1">
                  <h3 className="font-semibold">{new Date(rows[0]!.startedAt).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
                  <span className="text-[12px] text-muted tabular">{formatDuration(total)} focused</span>
                </div>
                <Card className="divide-y divide-line overflow-hidden">
                  {rows.map((r) => (
                    <div key={r.id}>
                      <button onClick={() => setOpen(open === r.id ? null : r.id)} className="w-full flex items-center gap-4 px-5 py-3 text-left hover:bg-card-2/40 transition">
                        <div className={cx('size-9 rounded-xl grid place-items-center shrink-0', r.phase === 'focus' ? 'bg-accent/12 text-accent' : 'bg-accent-2/12 text-accent-2')}>{r.phase === 'focus' ? <Zap className="size-4" /> : <Coffee className="size-4" />}</div>
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold truncate">{r.taskTitle ?? PHASE_LABEL[r.phase]}</p>
                          <p className="text-[12px] text-muted">
                            {new Date(r.startedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
                            {r.endedAt ? ` – ${new Date(r.endedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}` : ''}
                            {r.profileName ? ` · ${r.profileName}` : ''}
                          </p>
                        </div>
                        <Badge tone={r.outcome === 'completed' ? 'accent' : 'warn'}>{r.outcome === 'completed' ? 'Completed' : r.outcome === 'abandoned' ? 'Abandoned' : 'Interrupted'}</Badge>
                        <span className="w-24 text-right tabular font-semibold">{formatDuration(r.focusMs)}</span>
                        <ChevronDown className={cx('size-4 text-faint transition', open === r.id && 'rotate-180')} />
                      </button>
                      {open === r.id && <SessionDetail record={r} onDelete={() => setDeleting(r)} />}
                    </div>
                  ))}
                </Card>
              </section>
            )
          })}
        </div>
      )}
      <ConfirmDialog
        open={!!deleting}
        title="Delete this session record?"
        body="It is removed from history and statistics, and the task's tracked time is recalculated."
        confirmLabel="Delete record"
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await run(() => call('history:delete', deleting.id))
          setDeleting(null)
          setOpen(null)
          setV((x) => x + 1)
        }}
      />
    </div>
  )
}

function SessionDetail({ record: r, onDelete }: { record: FocusSessionRecord; onDelete: () => void }) {
  const events = useLoad(() => call('distractions:list', { sessionId: r.id, limit: 100 }), [r.id])
  return (
    <div className="px-5 pb-4 pl-[76px] text-[13px] space-y-3">
      <div className="grid grid-cols-4 gap-3">
        <Info k="Planned" v={formatDuration(r.plannedMs)} />
        <Info k="Recorded" v={formatDuration(r.focusMs)} />
        <Info k="Type" v={PHASE_LABEL[r.phase]} />
        <Info k="Distractions" v={String(r.distractions)} />
      </div>
      {events.data && events.data.length > 0 && (
        <ul className="space-y-1">
          {events.data.map((e) => (
            <li key={e.id} className="flex gap-3 text-muted">
              <span className="tabular text-faint">{new Date(e.occurredAt).toLocaleTimeString()}</span>
              <span className="text-fg">{e.appName}</span>
              <span>{e.detail}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex justify-end">
        <Button variant="ghost" size="sm" className="text-danger hover:text-danger" icon={<Trash2 className="size-3.5" />} onClick={onDelete}>
          Delete record
        </Button>
      </div>
    </div>
  )
}

function Info({ k, v }: { k: string; v: string }) {
  return (
    <div className="surface px-3 py-2">
      <p className="text-[11px] text-muted">{k}</p>
      <p className="font-semibold tabular">{v}</p>
    </div>
  )
}

export { IconButton }
