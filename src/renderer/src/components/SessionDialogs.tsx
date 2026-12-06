import { AnimatePresence, motion } from 'framer-motion'
import { BookOpen, Briefcase, Check, CheckCircle2, ChevronLeft, ChevronRight, Code2, Coffee, Music2, PenLine, Plus, RotateCcw, ShieldAlert, ShieldBan, ShieldCheck, SlidersHorizontal, Target, Timer, Zap } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { MODE_INFO } from '@shared/blocking-rules'
import { formatClock, formatDuration, PHASE_LABEL, PRESETS } from '@shared/timer'
import type { FocusProfile, Task } from '@shared/types'
import { call } from '@/lib/api'
import { useAction, useLoad, useStore } from '@/lib/store'
import { Badge, Button, Callout, Chip, cx, Dialog, Input, Stepper, Switch } from './ui'

export const PROFILE_ICONS: Record<string, typeof Code2> = { code: Code2, book: BookOpen, pen: PenLine, briefcase: Briefcase, sliders: SlidersHorizontal, target: Target, zap: Zap }

const PRIORITY_TONE = { urgent: 'danger', high: 'warn', medium: 'neutral', low: 'neutral' } as const

/** START FOCUS SESSION wizard: task → duration → profile → music. */
export function FocusSetupDialog() {
  const { setupOpen, openSetup, settings, spotify, setSnapshot, navigate, toast } = useStore()
  const run = useAction()
  const [step, setStep] = useState(0)
  const [taskId, setTaskId] = useState<number | null>(null)
  const [minutes, setMinutes] = useState(25)
  const [profileId, setProfileId] = useState<number | null>(null)
  const [music, setMusic] = useState(true)
  const [quickTitle, setQuickTitle] = useState('')
  const [starting, setStarting] = useState(false)
  const tasks = useLoad(() => (setupOpen ? call('tasks:list') : Promise.resolve([] as Task[])), [setupOpen])
  const profiles = useLoad(() => (setupOpen ? call('profiles:list') : Promise.resolve([] as FocusProfile[])), [setupOpen])
  const spotifySettings = useLoad(() => (setupOpen ? call('spotify:settings') : Promise.resolve(null)), [setupOpen])

  const open = tasks.data?.filter((t) => t.status === 'todo' || t.status === 'in_progress') ?? []
  const profile = profiles.data?.find((p) => p.id === profileId) ?? null

  useEffect(() => {
    if (!setupOpen || !settings) return
    setStep(0)
    setQuickTitle('')
    setMinutes(settings.defaultFocusMin)
    setMusic(true)
  }, [setupOpen, settings])

  useEffect(() => {
    if (!setupOpen || !profiles.data?.length || !settings) return
    const def = profiles.data.find((p) => p.id === settings.defaultProfileId) ?? profiles.data[0]!
    setProfileId(def.id)
  }, [setupOpen, profiles.data, settings])

  useEffect(() => {
    if (!setupOpen) return
    const inProgress = open.find((t) => t.status === 'in_progress')
    setTaskId(inProgress?.id ?? null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setupOpen, tasks.data])

  const playlistName = profile?.playlistName ?? spotifySettings.data?.defaultPlaylistName ?? null
  const steps = ['Task', 'Duration', 'Profile', 'Music']

  const start = async () => {
    setStarting(true)
    const snap = await run(() => call('session:start', { taskId, minutes, profileId, music: music && !!spotify?.connected }))
    setStarting(false)
    if (snap) {
      setSnapshot(snap)
      openSetup(false)
      navigate('focus')
      if (profile && profile.blockingMode !== 'off' && profile.blockedAppIds.length === 0)
        toast({ kind: 'info', title: 'No apps are blocked in this profile', message: 'Add distracting apps under App Blocking to enforce focus.' })
    }
  }

  const addQuick = async () => {
    if (!quickTitle.trim()) return
    const t = await run(() => call('tasks:create', { title: quickTitle.trim(), status: 'todo' }))
    if (t) {
      setQuickTitle('')
      setTaskId(t.id)
      tasks.reload()
    }
  }

  return (
    <Dialog
      open={setupOpen}
      onClose={() => openSetup(false)}
      title="Start a focus session"
      width="max-w-2xl"
      footer={
        <div className="flex w-full items-center justify-between">
          <Button variant="ghost" icon={<ChevronLeft className="size-4" />} disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
            Back
          </Button>
          {step < 3 ? (
            <Button variant="secondary" onClick={() => setStep((s) => s + 1)}>
              Next <ChevronRight className="size-4" />
            </Button>
          ) : (
            <Button variant="primary" size="lg" loading={starting} icon={<Zap className="size-4" />} onClick={start}>
              Start {minutes} min focus
            </Button>
          )}
        </div>
      }
    >
      <ol className="flex items-center gap-2 mb-6" aria-label="Steps">
        {steps.map((label, i) => (
          <li key={label} className="flex items-center gap-2 flex-1">
            <button onClick={() => setStep(i)} className={cx('flex items-center gap-2 text-[12px] font-semibold', i === step ? 'text-fg' : 'text-muted hover:text-fg')}>
              <span className={cx('size-6 rounded-full grid place-items-center text-[11px] border', i < step ? 'bg-accent text-black border-accent' : i === step ? 'border-accent text-accent' : 'border-line')}>
                {i < step ? <Check className="size-3.5" /> : i + 1}
              </span>
              {label}
            </button>
            {i < 3 && <span className="flex-1 h-px bg-line" />}
          </li>
        ))}
      </ol>

      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.16 }}>
          {step === 0 && (
            <div className="space-y-3">
              <p className="text-muted">What will you work on? Focus time is added to the task automatically.</p>
              <div className="flex gap-2">
                <Input placeholder="Quick add a task…" value={quickTitle} onChange={(e) => setQuickTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addQuick()} />
                <Button onClick={addQuick} icon={<Plus className="size-4" />} disabled={!quickTitle.trim()}>
                  Add
                </Button>
              </div>
              <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
                <TaskOption selected={taskId === null} onClick={() => setTaskId(null)} title="No specific task" sub="Just focus" />
                {open.map((t) => (
                  <TaskOption
                    key={t.id}
                    selected={taskId === t.id}
                    onClick={() => setTaskId(t.id)}
                    title={t.title}
                    sub={[t.estimatedMin ? `est. ${formatDuration(t.estimatedMin * 60000)}` : null, t.actualMs ? `${formatDuration(t.actualMs)} spent` : null, t.status === 'in_progress' ? 'In progress' : null].filter(Boolean).join(' · ')}
                    badge={t.priority !== 'medium' && t.priority !== 'low' ? <Badge tone={PRIORITY_TONE[t.priority]}>{t.priority}</Badge> : null}
                  />
                ))}
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-3">
                {PRESETS.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setMinutes(p.minutes)}
                    className={cx('text-left p-4 rounded-2xl border transition', minutes === p.minutes ? 'border-accent/60 bg-accent/10' : 'border-line bg-card-2 hover:border-line-strong')}
                  >
                    <p className="text-[12px] font-semibold text-muted">{p.label}</p>
                    <p className="font-display text-[26px] font-semibold tabular">{p.minutes} min</p>
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between surface p-4">
                <div>
                  <p className="font-semibold">Custom duration</p>
                  <p className="text-[12px] text-muted">1 – 240 minutes</p>
                </div>
                <Stepper label="focus minutes" value={minutes} onChange={setMinutes} min={1} max={240} step={minutes >= 30 ? 5 : 1} unit="min" />
              </div>
              <div className="flex gap-2">
                {[5, 10, 15, 20].map((m) => (
                  <Chip key={m} active={minutes === m} onClick={() => setMinutes(m)}>
                    {m} mins
                  </Chip>
                ))}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-2">
              {profiles.data?.map((p) => {
                const Icon = PROFILE_ICONS[p.icon] ?? Target
                const sel = p.id === profileId
                return (
                  <button
                    key={p.id}
                    onClick={() => {
                      setProfileId(p.id)
                      setMinutes(p.focusMin)
                    }}
                    className={cx('w-full flex items-center gap-4 p-3.5 rounded-2xl border text-left transition', sel ? 'border-accent/60 bg-accent/10' : 'border-line bg-card-2 hover:border-line-strong')}
                  >
                    <div className={cx('size-10 rounded-xl grid place-items-center', sel ? 'bg-accent text-black' : 'bg-bg-2 text-muted')}>
                      <Icon className="size-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold">{p.name}</p>
                      <p className="text-[12px] text-muted truncate">{p.description}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <Badge tone={p.blockingMode === 'off' ? 'neutral' : p.blockingMode === 'warn' ? 'warn' : 'accent'}>{MODE_INFO[p.blockingMode].label}</Badge>
                      <p className="text-[11px] text-faint mt-1">{p.blockedAppIds.length} blocked · {p.focusMin} min</p>
                    </div>
                  </button>
                )
              })}
              {profile && profile.blockingMode !== 'off' && (
                <p className="text-[12px] text-muted pt-2 flex items-center gap-2">
                  <ShieldCheck className="size-4 text-accent" /> {MODE_INFO[profile.blockingMode].detail} Pausing or stopping the session lifts restrictions instantly.
                </p>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between surface p-4">
                <div className="flex items-center gap-3">
                  <Music2 className="size-5 text-accent" />
                  <div>
                    <p className="font-semibold">Play music when the session starts</p>
                    <p className="text-[12px] text-muted">{playlistName ? `Playlist: ${playlistName}` : 'Uses the profile playlist or your default playlist'}</p>
                  </div>
                </div>
                <Switch label="Play music" checked={music && !!spotify?.connected} disabled={!spotify?.connected} onChange={setMusic} />
              </div>
              {!spotify?.connected && <Callout title="Spotify is not connected">Connect Spotify from the Spotify page to start a playlist automatically. Your session works fine without it.</Callout>}
              {spotify?.connected && !playlistName && <Callout tone="warn" title="No playlist chosen">Pick a default playlist on the Spotify page, or set one per profile under App Blocking → Profiles.</Callout>}
              {spotify?.connected && !spotify.premium && <Callout tone="warn" title="Spotify Premium required for autoplay">Spotify only allows starting playlists remotely on Premium accounts. You can still use media keys.</Callout>}
              <div className="surface p-4 text-[13px] space-y-1.5">
                <p className="font-semibold mb-2">Summary</p>
                <Row k="Task" v={open.find((t) => t.id === taskId)?.title ?? 'No specific task'} />
                <Row k="Duration" v={`${minutes} minutes`} />
                <Row k="Profile" v={profile ? `${profile.name} · ${MODE_INFO[profile.blockingMode].label}` : 'None'} />
                <Row k="Blocked apps" v={profile ? String(profile.blockedAppIds.length) : '0'} />
              </div>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </Dialog>
  )
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-muted">{k}</span>
      <span className="font-semibold text-right truncate">{v}</span>
    </div>
  )
}

function TaskOption({ selected, onClick, title, sub, badge }: { selected: boolean; onClick: () => void; title: string; sub?: string; badge?: React.ReactNode }) {
  return (
    <button onClick={onClick} className={cx('w-full flex items-center gap-3 p-3 rounded-2xl border text-left transition', selected ? 'border-accent/60 bg-accent/10' : 'border-line bg-card-2 hover:border-line-strong')}>
      <span className={cx('size-5 rounded-full border-2 grid place-items-center shrink-0', selected ? 'border-accent bg-accent' : 'border-line-strong')}>{selected && <Check className="size-3 text-black" />}</span>
      <span className="flex-1 min-w-0">
        <span className="block font-semibold truncate">{title}</span>
        {sub && <span className="block text-[12px] text-muted truncate">{sub}</span>}
      </span>
      {badge}
    </button>
  )
}

function useAlarm() {
  const { settings } = useStore()
  const audio = useRef<HTMLAudioElement | null>(null)
  return {
    play() {
      if (!settings?.sound) return
      try {
        const a = new Audio(new URL('sounds/alarm.mp3', document.baseURI).href)
        a.volume = settings.soundVolume
        audio.current = a
        void a.play().catch(() => undefined)
        // Let it ring briefly, then fade out.
        setTimeout(() => {
          const fade = setInterval(() => {
            if (a.volume <= 0.05) {
              a.pause()
              clearInterval(fade)
            } else a.volume = Math.max(0, a.volume - 0.05)
          }, 60)
        }, 3500)
      } catch {
        /* audio unavailable */
      }
    },
    stop() {
      audio.current?.pause()
    }
  }
}

/** Completion summary + next step (break or another round). */
export function SessionSummaryDialog() {
  const { summary, clearSummary, settings, setSnapshot, snapshot, navigate } = useStore()
  const run = useAction()
  const alarm = useAlarm()
  const [busy, setBusy] = useState<string | null>(null)
  const profile = useLoad(() => (summary ? call('profiles:list') : Promise.resolve([] as FocusProfile[])), [summary?.sessionId])

  useEffect(() => {
    if (summary && summary.outcome === 'completed') alarm.play()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary?.sessionId])

  const autoStarted = !!snapshot?.active && snapshot.active.timer.startedAt >= (summary?.endedAt ?? Infinity) - 2000
  const prof = useMemo(() => profile.data?.find((p) => p.id === summary?.profileId) ?? null, [profile.data, summary])
  if (!summary || !settings) return null

  const isFocus = summary.phase === 'focus'
  const breakMin = summary.nextPhase === 'long_break' ? (prof?.longBreakMin ?? settings.longBreakMin) : (prof?.shortBreakMin ?? settings.shortBreakMin)
  const close = () => {
    alarm.stop()
    clearSummary()
  }
  const startNext = async (phase: 'focus' | 'short_break' | 'long_break', minutes: number) => {
    setBusy(phase)
    const snap = await run(() => call('session:start', { phase, taskId: summary.taskId, minutes, profileId: summary.profileId, music: phase === 'focus' }))
    setBusy(null)
    if (snap) {
      setSnapshot(snap)
      navigate('focus')
      close()
    }
  }

  const completed = summary.outcome === 'completed'
  return (
    <Dialog open onClose={close} width="max-w-md">
      <div className="text-center pt-4">
        <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 18 }} className={cx('mx-auto size-16 rounded-full grid place-items-center', completed ? 'bg-accent/15 text-accent' : 'bg-warn/15 text-warn')}>
          {completed ? isFocus ? <CheckCircle2 className="size-8" /> : <Coffee className="size-8" /> : <ShieldAlert className="size-8" />}
        </motion.div>
        <h2 className="font-display text-[22px] font-semibold mt-4">{isFocus ? (completed ? 'Focus session complete' : 'Session stopped early') : 'Break finished'}</h2>
        <p className="text-muted mt-1">{summary.taskTitle ?? (isFocus ? 'Untitled focus session' : PHASE_LABEL[summary.phase])}</p>
      </div>
      <div className="grid grid-cols-2 gap-2 my-6">
        <SummaryStat label="Planned" value={formatClock(summary.plannedMs)} />
        <SummaryStat label={isFocus ? 'Focused' : 'Rested'} value={formatDuration(summary.focusMs)} accent />
        {isFocus && <SummaryStat label="Distractions" value={String(summary.distractions)} />}
        {isFocus && <SummaryStat label="Tasks completed" value={String(summary.tasksCompletedDuring)} />}
      </div>
      {autoStarted ? (
        <Button variant="primary" className="w-full" onClick={close}>
          Continue — {PHASE_LABEL[snapshot!.active!.timer.phase]} started
        </Button>
      ) : (
        <div className="space-y-2">
          {isFocus && !completed ? (
            <Button variant="primary" className="w-full" size="lg" loading={busy === 'focus'} icon={<RotateCcw className="size-4" />} onClick={() => startNext('focus', Math.round(summary.plannedMs / 60000))}>
              Start another focus session
            </Button>
          ) : isFocus ? (
            <>
              <Button variant="primary" className="w-full" size="lg" loading={busy === summary.nextPhase} icon={<Coffee className="size-4" />} onClick={() => startNext(summary.nextPhase === 'focus' ? 'short_break' : summary.nextPhase, breakMin)}>
                Take a {summary.nextPhase === 'long_break' ? 'long' : 'short'} break · {breakMin} min
              </Button>
              <Button variant="secondary" className="w-full" loading={busy === 'focus'} icon={<RotateCcw className="size-4" />} onClick={() => startNext('focus', Math.round(summary.plannedMs / 60000))}>
                Another focus session
              </Button>
            </>
          ) : (
            <Button variant="primary" className="w-full" size="lg" loading={busy === 'focus'} icon={<Timer className="size-4" />} onClick={() => startNext('focus', prof?.focusMin ?? settings.defaultFocusMin)}>
              Start focusing · {prof?.focusMin ?? settings.defaultFocusMin} min
            </Button>
          )}
          <Button variant="ghost" className="w-full" onClick={close}>
            Done for now
          </Button>
        </div>
      )}
    </Dialog>
  )
}

function SummaryStat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="surface p-3 text-center">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">{label}</p>
      <p className={cx('font-display text-[22px] font-semibold tabular mt-0.5', accent && 'text-accent')}>{value}</p>
    </div>
  )
}

/** Shown after a crash/restart interrupted a session. */
export function RecoveryDialog() {
  const { snapshot, setSnapshot } = useStore()
  const run = useAction()
  const rec = snapshot?.recovery
  const [busy, setBusy] = useState<string | null>(null)
  if (!rec) return null
  const act = async (action: 'resume' | 'pause' | 'end') => {
    setBusy(action)
    const s = await run(() => call('session:recover', { action }))
    setBusy(null)
    if (s) setSnapshot(s)
  }
  const at = new Date(rec.lastHeartbeat).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  return (
    <Dialog open onClose={() => act('pause')} title="Session recovered" width="max-w-md" dismissable={false}>
      <div className="flex items-start gap-4">
        <div className="size-11 rounded-2xl bg-accent-2/15 text-accent-2 grid place-items-center shrink-0">
          <ShieldBan className="size-5" />
        </div>
        <div className="text-muted leading-relaxed">
          FocusFlow was closed or restarted during a <b className="text-fg">{PHASE_LABEL[rec.phase].toLowerCase()}</b> session{rec.taskTitle ? <> on <b className="text-fg">{rec.taskTitle}</b></> : null}.
          <br />
          <span className="tabular">{formatDuration(rec.elapsedMs)}</span> of {formatDuration(rec.plannedMs)} was recorded up to {at}. Time after that was not counted, and no apps are blocked until you resume.
        </div>
      </div>
      <div className="grid gap-2 mt-6">
        <Button variant="primary" loading={busy === 'resume'} onClick={() => act('resume')}>
          Resume session
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button loading={busy === 'pause'} onClick={() => act('pause')}>
            Keep paused
          </Button>
          <Button variant="ghost" loading={busy === 'end'} onClick={() => act('end')}>
            End and save
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
