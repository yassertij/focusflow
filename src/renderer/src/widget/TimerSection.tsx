import { Minus, Plus, RotateCcw, Zap } from 'lucide-react'
import { useEffect, useState } from 'react'
import { formatClock, PHASE_LABEL, progress, remainingMs } from '@shared/timer'
import { call } from '@/lib/api'
import { useNow } from '@/lib/store'
import { cx } from '@/components/ui'
import { PlayPauseGlyph, ProgressRing } from './ProgressRing'
import type { WidgetData } from './useWidgetData'

/** Ring + FOCUS + time + task, with Start / Pause / Resume / Reset and a duration control. */
export function TimerSection({ data, onError }: { data: WidgetData; onError: (m: string) => void }) {
  const a = data.snap?.active ?? null
  const running = a?.timer.status === 'running'
  const now = useNow(!!a, 250)
  const color = !a || a.timer.phase === 'focus' ? 'var(--accent)' : 'var(--accent-2)'
  const [idleMinutes, setIdleMinutes] = useState(25)
  const [confirmReset, setConfirmReset] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (data.settings) setIdleMinutes(data.settings.defaultFocusMin)
  }, [data.settings?.defaultFocusMin]) // eslint-disable-line react-hooks/exhaustive-deps

  // Reset needs a second click within 3 s, so the timer can't be wiped by accident.
  useEffect(() => {
    if (!confirmReset) return
    const t = setTimeout(() => setConfirmReset(false), 3000)
    return () => clearTimeout(t)
  }, [confirmReset])

  const run = async (fn: () => Promise<typeof data.snap>) => {
    if (busy) return
    setBusy(true)
    try {
      const s = await fn()
      if (s) data.setSnap(s)
    } catch (e) {
      onError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const minutes = a ? Math.round(a.timer.plannedMs / 60_000) : idleMinutes
  const step = minutes >= 30 ? 5 : 1
  const changeDuration = (delta: number) => {
    const next = Math.min(240, Math.max(1, minutes + delta))
    if (a) void run(() => call('session:setDuration', next))
    else setIdleMinutes(next)
  }

  const label = a ? (a.timer.phase === 'focus' ? 'FOCUS' : PHASE_LABEL[a.timer.phase].toUpperCase()) : 'FOCUS'
  const time = formatClock(a ? remainingMs(a.timer, now) : idleMinutes * 60_000)

  return (
    <div className="flex items-center gap-3.5 min-w-0">
      <button
        onClick={() => (a ? void run(() => call(running ? 'session:pause' : 'session:resume')) : void run(() => call('session:quickStart', { minutes: idleMinutes })))}
        aria-label={a ? (running ? 'Pause' : 'Reprendre') : 'Démarrer'}
        className="no-drag group rounded-full"
      >
        <ProgressRing size={60} stroke={5} remaining={a ? 1 - progress(a.timer, now) : 1} active={!!a} running={running} color={color}>
          <span className="size-[34px] rounded-full grid place-items-center transition-transform group-hover:scale-110 group-active:scale-95" style={{ background: color, color: '#04140a' }}>
            <PlayPauseGlyph running={running} size={13} />
          </span>
        </ProgressRing>
      </button>

      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-bold tracking-[0.2em] flex items-center gap-1.5" style={{ color }}>
          {label}
          {a && !running && <span className="text-warn">· PAUSE</span>}
        </p>
        <p className={cx('font-display font-semibold tabular text-[30px] leading-none tracking-tight mt-0.5 transition-opacity', a && !running && 'opacity-60')}>{time}</p>
        <p className="text-[11.5px] text-muted truncate mt-1" title={a?.taskTitle ?? undefined}>
          {a ? (a.taskTitle ?? (a.timer.phase === 'focus' ? 'Aucune tâche' : 'Faites une pause')) : 'Prêt à vous concentrer'}
        </p>
      </div>

      <div className="no-drag flex items-center gap-1.5 shrink-0">
        <div className="flex items-center h-8 rounded-full border border-line bg-card-2/60" title={a ? 'Durée de la session en cours' : 'Durée de la prochaine session'}>
          <button aria-label="Réduire la durée" onClick={() => changeDuration(-step)} className="ff-btn size-8 grid place-items-center rounded-full">
            <Minus className="size-3.5" />
          </button>
          <span className="text-[12px] font-semibold tabular w-11 text-center">{minutes} min</span>
          <button aria-label="Augmenter la durée" onClick={() => changeDuration(step)} className="ff-btn size-8 grid place-items-center rounded-full">
            <Plus className="size-3.5" />
          </button>
        </div>

        {a ? (
          <>
            <button onClick={() => void run(() => call(running ? 'session:pause' : 'session:resume'))} className="ff-btn h-8 px-3.5 rounded-full text-[12px] font-semibold border border-line bg-card-2/60">
              {running ? 'Pause' : 'Reprendre'}
            </button>
            <button
              onClick={() => (confirmReset ? void run(() => call('session:restart', { confirmed: true })).then(() => setConfirmReset(false)) : setConfirmReset(true))}
              title="Réinitialiser (cliquer deux fois)"
              aria-label="Réinitialiser le timer"
              className={cx('ff-btn h-8 rounded-full grid place-items-center border transition-all', confirmReset ? 'px-3 text-[12px] font-semibold border-warn/60 text-warn bg-warn/10' : 'w-8 border-line bg-card-2/60')}
            >
              {confirmReset ? 'Confirmer' : <RotateCcw className="size-3.5" />}
            </button>
          </>
        ) : (
          <button onClick={() => void run(() => call('session:quickStart', { minutes: idleMinutes }))} className="ff-btn-accent h-8 px-3.5 rounded-full text-[12px] font-bold text-black inline-flex items-center gap-1.5" style={{ background: 'var(--accent)' }}>
            <Zap className="size-3.5" /> Démarrer
          </button>
        )}
      </div>
    </div>
  )
}
