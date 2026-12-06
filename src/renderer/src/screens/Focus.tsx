import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, Coffee, LifeBuoy, Pause, PictureInPicture2, Play, RotateCcw, ShieldBan, ShieldCheck, Square, Zap } from 'lucide-react'
import { useEffect, useState } from 'react'
import { MODE_INFO } from '@shared/blocking-rules'
import { formatClock, formatDuration, PHASE_LABEL, PRESETS, progress, remainingMs } from '@shared/timer'
import { call } from '@/lib/api'
import { usePlayback } from '@/lib/playback'
import { useAction, useNow, useStore } from '@/lib/store'
import { Cover, ProgressBar, TransportControls } from '@/components/Player'
import { Badge, Button, Chip, ConfirmDialog, cx, IconButton } from '@/components/ui'
import { Equalizer, SessionDots, TimerRing } from '@/components/visuals'

export function phaseColors(phase: string) {
  return phase === 'focus' ? { color: 'var(--accent)', to: '#5eead4' } : { color: 'var(--accent-2)', to: '#c4b5fd' }
}

export function FocusScreen() {
  const { snapshot, setSnapshot, settings, openSetup, blocker, spotify } = useStore()
  const { playback } = usePlayback()
  const run = useAction()
  const a = snapshot?.active ?? null
  const running = a?.timer.status === 'running'
  const now = useNow(!!a, 200)
  const [confirm, setConfirm] = useState<'stop' | 'restart' | null>(null)
  const [preset, setPreset] = useState<number>(settings?.defaultFocusMin ?? 25)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || (e.target as HTMLElement).closest('input,textarea,button,select,[role="dialog"]')) return
      e.preventDefault()
      if (!a) openSetup(true)
      else void run(() => call(running ? 'session:pause' : 'session:resume')).then((s) => s && setSnapshot(s))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [a, running, openSetup, run, setSnapshot])

  if (!a) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-8 px-8 relative overflow-hidden">
        <TimerRing progress={0} size={380} color="var(--accent)" colorTo="#5eead4" paused>
          <p className="text-[12px] font-bold uppercase tracking-[0.2em] text-muted">Ready</p>
          <p className="font-display font-semibold tabular text-[84px] leading-none tracking-tight mt-2">{formatClock(preset * 60_000)}</p>
          <div className="mt-4">
            <SessionDots total={settings?.sessionsBeforeLong ?? 4} done={0} />
          </div>
        </TimerRing>
        <div className="flex gap-2 flex-wrap justify-center">
          {PRESETS.map((p) => (
            <Chip key={p.id} active={preset === p.minutes} onClick={() => setPreset(p.minutes)}>
              {p.label} · {p.minutes}m
            </Chip>
          ))}
        </div>
        <Button variant="primary" size="xl" icon={<Zap className="size-5" />} onClick={() => openSetup(true)} className="uppercase">
          Start focus session
        </Button>
        <p className="text-[12px] text-faint">Press Space to start · Ctrl+Alt+Shift+O lifts app blocking in an emergency</p>
        <PopOutButton labelled />
      </div>
    )
  }

  const t = a.timer
  const isFocus = t.phase === 'focus'
  const { color, to } = phaseColors(t.phase)
  const left = remainingMs(t, now)
  const overrideLeft = a.overrideUntil ? Math.max(0, a.overrideUntil - now) : 0
  const blockingOn = isFocus && running && a.blockingMode !== 'off'

  const act = async (channel: 'session:pause' | 'session:resume' | 'session:override' | 'session:completeTask') => {
    const s = await run(() => call(channel))
    if (s) setSnapshot(s)
  }

  return (
    <div className="h-full grid grid-cols-[1fr_340px] max-[1180px]:grid-cols-1 overflow-hidden">
      <div className="relative flex flex-col items-center justify-center gap-7 px-8 py-6 overflow-y-auto">
        <div className="flex items-center gap-2">
          <Badge tone={isFocus ? 'accent' : 'purple'}>
            {isFocus ? <Zap className="size-3" /> : <Coffee className="size-3" />} {PHASE_LABEL[t.phase]}
          </Badge>
          {a.profileName && <Badge>{a.profileName}</Badge>}
          {t.status === 'paused' && <Badge tone="warn">Paused</Badge>}
          <PopOutButton />
        </div>

        <TimerRing progress={progress(t, now)} size={420} stroke={16} color={color} colorTo={to} paused={!running}>
          <p className="text-[12px] font-bold uppercase tracking-[0.22em] text-muted">{isFocus ? 'Focus' : 'Breathe'}</p>
          <motion.p key={t.status} initial={{ opacity: 0.6 }} animate={{ opacity: running ? 1 : [1, 0.45, 1] }} transition={running ? {} : { repeat: Infinity, duration: 2 }} className="font-display font-semibold tabular text-[96px] leading-none tracking-tight mt-2">
            {formatClock(left)}
          </motion.p>
          <p className="text-muted mt-3 max-w-[260px] truncate">{a.taskTitle ?? (isFocus ? 'No specific task' : 'Step away from the screen')}</p>
          <div className="mt-4">
            <SessionDots total={a.sessionsBeforeLong} done={a.cycleIndex} current={isFocus} color={color} />
          </div>
        </TimerRing>

        <div className="flex items-center gap-5">
          <IconButton label="Restart session" size="lg" onClick={() => setConfirm('restart')}>
            <RotateCcw className="size-5" />
          </IconButton>
          <Button
            variant="secondary"
            size="xl"
            className="min-w-44 uppercase tracking-[0.18em] bg-card-2"
            icon={running ? <Pause className="size-5 fill-current" /> : <Play className="size-5 fill-current" />}
            onClick={() => act(running ? 'session:pause' : 'session:resume')}
          >
            {running ? 'Pause' : 'Resume'}
          </Button>
          <IconButton label={isFocus ? 'Stop session' : 'Skip break'} size="lg" onClick={() => setConfirm('stop')}>
            <Square className="size-4 fill-current" />
          </IconButton>
        </div>

        <div className="flex items-center gap-2 text-[12px] text-faint">
          {a.taskId && isFocus && (
            <Button variant="ghost" size="sm" icon={<CheckCircle2 className="size-4" />} onClick={() => act('session:completeTask')}>
              Mark task complete
            </Button>
          )}
          {blockingOn && (
            <Button variant="ghost" size="sm" icon={<LifeBuoy className="size-4" />} onClick={() => act('session:override')} disabled={overrideLeft > 0}>
              {overrideLeft > 0 ? `Override active · ${formatClock(overrideLeft)}` : `Emergency override (${settings?.emergencyOverrideMin ?? 5} min)`}
            </Button>
          )}
        </div>
      </div>

      <aside className="border-l border-line bg-bg-2/40 p-5 space-y-4 overflow-y-auto max-[1180px]:hidden">
        <div className="card p-4">
          <div className="flex items-center justify-between mb-3">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted">App blocking</p>
            {blockingOn ? <ShieldCheck className="size-4 text-accent" /> : <ShieldBan className="size-4 text-faint" />}
          </div>
          {!isFocus ? (
            <p className="text-[13px] text-muted">Breaks are unrestricted. Blocking resumes with your next focus session.</p>
          ) : a.blockingMode === 'off' ? (
            <p className="text-[13px] text-muted">This profile does not block apps.</p>
          ) : !running ? (
            <p className="text-[13px] text-muted">Paused — all restrictions are lifted until you resume.</p>
          ) : (
            <>
              <p className="text-[13px] font-semibold">{MODE_INFO[a.blockingMode].label}</p>
              <p className="text-[12px] text-muted mt-0.5 mb-3">{MODE_INFO[a.blockingMode].detail}</p>
              {blocker && !blocker.available && <p className="text-[12px] text-warn mb-2">Process monitoring is unavailable — nothing can be blocked.</p>}
              {blocker?.lastError && <p className="text-[12px] text-warn mb-2">{blocker.lastError}</p>}
              <div className="flex flex-wrap gap-1.5">
                {(blocker?.restricted ?? []).length === 0 ? (
                  <p className="text-[12px] text-faint">No apps in this profile's block list.</p>
                ) : (
                  blocker!.restricted.map((r) => <Badge key={r.exeName}>{r.name}</Badge>)
                )}
              </div>
              {overrideLeft > 0 && <p className="text-[12px] text-warn mt-3">Override active for {formatClock(overrideLeft)}.</p>}
            </>
          )}
          <div className="mt-4 pt-3 border-t border-line flex justify-between text-[12px]">
            <span className="text-muted">Distractions this session</span>
            <span className="font-bold tabular">{a.distractions}</span>
          </div>
        </div>

        {spotify?.connected || playback?.track ? <NowPlayingCard /> : null}

        <div className="card p-4 text-[13px] space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted mb-1">Session</p>
          <Line k="Planned" v={formatDuration(t.plannedMs)} />
          <Line k="Started" v={new Date(t.startedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })} />
          <Line k="Ends at" v={running ? new Date(now + left).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : '—'} />
          {t.excludedMs > 0 && <Line k="Sleep (not counted)" v={formatDuration(t.excludedMs)} />}
          <Line k="Focus today" v={formatDuration(snapshot!.completedFocusToday)} />
        </div>
      </aside>

      <ConfirmDialog
        open={confirm === 'stop'}
        title={isFocus ? 'Stop this focus session?' : 'Skip the rest of this break?'}
        body={isFocus ? 'The time you have focused so far is saved, and the session is recorded as interrupted. App restrictions are lifted immediately.' : 'Your break ends now and is recorded as shortened.'}
        confirmLabel={isFocus ? 'Stop session' : 'Skip break'}
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          const s = await run(() => call('session:stop', { confirmed: true }))
          if (s) setSnapshot(s)
          setConfirm(null)
        }}
      />
      <ConfirmDialog
        open={confirm === 'restart'}
        title="Restart from the beginning?"
        body="The current attempt is saved as interrupted and a fresh timer starts with the same settings."
        confirmLabel="Restart"
        tone="primary"
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          const s = await run(() => call('session:restart', { confirmed: true }))
          if (s) setSnapshot(s)
          setConfirm(null)
        }}
      />
    </div>
  )
}

/** Opens or closes the always-on-top floating timer. */
function PopOutButton({ labelled }: { labelled?: boolean }) {
  const run = useAction()
  const toggle = () => run(() => call('mini:toggle'))
  return labelled ? (
    <Button variant="ghost" size="sm" icon={<PictureInPicture2 className="size-4" />} onClick={toggle}>
      Floating timer
    </Button>
  ) : (
    <button onClick={toggle} title="Show or hide the floating timer that stays on top of your work" className="h-6 px-2 rounded-full border border-line text-[11px] font-semibold text-muted hover:text-fg hover:border-line-strong inline-flex items-center gap-1 transition">
      <PictureInPicture2 className="size-3" /> Pop out
    </button>
  )
}

function Line({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-muted">{k}</span>
      <span className="font-semibold tabular">{v}</span>
    </div>
  )
}

export function NowPlayingCard({ large }: { large?: boolean }) {
  const { playback, error } = usePlayback()
  const { navigate } = useStore()
  const track = playback?.track
  return (
    <div className={cx('card p-4', large && 'p-5')}>
      <div className="flex items-center justify-between mb-3">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Now playing</p>
        <button onClick={() => navigate('spotify')} className="text-[12px] text-muted hover:text-fg">
          Open player
        </button>
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={track?.id ?? 'none'} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-3">
          <Cover src={track?.image} size={large ? 72 : 56} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold truncate flex items-center gap-2">
              {track?.name ?? 'Nothing playing'} {playback?.isPlaying && <Equalizer playing />}
            </p>
            <p className="text-[12px] text-muted truncate">{track?.artists ?? (error ? error.message : 'Play something in Spotify')}</p>
          </div>
        </motion.div>
      </AnimatePresence>
      <div className="mt-3 space-y-2 flex flex-col items-center">
        <ProgressBar compact />
        <TransportControls />
      </div>
    </div>
  )
}
