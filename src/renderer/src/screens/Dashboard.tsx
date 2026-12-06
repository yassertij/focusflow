import { motion } from 'framer-motion'
import { AlarmClock, ArrowRight, CalendarClock, CheckCircle2, Circle, Flame, Music2, Pause, Play, ShieldBan, Target, Timer, Zap } from 'lucide-react'
import { MODE_INFO } from '@shared/blocking-rules'
import { formatClock, formatDuration, nextPhase, PHASE_LABEL, progress, remainingMs } from '@shared/timer'
import { call } from '@/lib/api'
import { usePlayback } from '@/lib/playback'
import { useAction, useLoad, useNow, useStore } from '@/lib/store'
import { Badge, Button, Card, cx, EmptyState, SectionTitle, Skeleton } from '@/components/ui'
import { SessionDots, StatTile, TimerRing } from '@/components/visuals'
import { NowPlayingCard, phaseColors } from './Focus'
import { PROFILE_ICONS } from '@/components/SessionDialogs'

function greeting() {
  const h = new Date().getHours()
  return h < 5 ? 'Working late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

export function Dashboard() {
  const { snapshot, setSnapshot, openSetup, navigate, settings, spotify, dataVersion, blocker } = useStore()
  const run = useAction()
  const { playback } = usePlayback()
  const dash = useLoad(() => call('stats:dashboard'), [dataVersion])
  const profiles = useLoad(() => call('profiles:list'), [dataVersion])
  const a = snapshot?.active
  const now = useNow(!!a && a.timer.status === 'running', 500)

  const activeProfile = profiles.data?.find((p) => p.id === (a?.profileId ?? settings?.defaultProfileId)) ?? profiles.data?.[0]
  const goalMs = (dash.data?.dailyGoalMin ?? 120) * 60_000
  // Only completed sessions count toward the goal, never a timer that is merely running.
  const todayMs = dash.data?.todayFocusMs ?? 0
  const goalPct = Math.min(1, todayMs / goalMs)

  let nextBreak = 'Start a session to schedule your next break'
  if (a) {
    if (a.timer.phase === 'focus') {
      const np = nextPhase('focus', a.cycleIndex + 1, a.sessionsBeforeLong)
      nextBreak = `${np === 'long_break' ? 'Long' : 'Short'} break in ${formatClock(remainingMs(a.timer, now))}`
    } else nextBreak = `On a break — focus resumes in ${formatClock(remainingMs(a.timer, now))}`
  }

  return (
    <div className="p-8 max-w-[1500px] mx-auto space-y-6">
      <div className="flex items-end justify-between gap-6">
        <div>
          <p className="text-muted">{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 className="font-display text-[30px] font-semibold tracking-tight">{greeting()}.</h1>
        </div>
        {!a && (
          <Button variant="primary" size="xl" icon={<Zap className="size-5" />} onClick={() => openSetup(true)} className="uppercase">
            Start focus session
          </Button>
        )}
      </div>

      <div className="grid grid-cols-12 gap-5">
        {/* Current session */}
        <Card className="col-span-7 max-[1200px]:col-span-12 p-6 relative overflow-hidden">
          <SectionTitle>Current session</SectionTitle>
          <div className="flex items-center gap-8">
            {a ? (
              <TimerRing progress={progress(a.timer, now)} size={250} stroke={12} color={phaseColors(a.timer.phase).color} colorTo={phaseColors(a.timer.phase).to} paused={a.timer.status !== 'running'}>
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted">{PHASE_LABEL[a.timer.phase]}</p>
                <p className="font-display font-semibold tabular text-[52px] leading-none tracking-tight mt-1">{formatClock(remainingMs(a.timer, now))}</p>
                <div className="mt-3">
                  <SessionDots total={a.sessionsBeforeLong} done={a.cycleIndex} current={a.timer.phase === 'focus'} color={phaseColors(a.timer.phase).color} />
                </div>
              </TimerRing>
            ) : (
              <TimerRing progress={0} size={250} stroke={12} paused>
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted">Ready</p>
                <p className="font-display font-semibold tabular text-[52px] leading-none tracking-tight mt-1">{formatClock((settings?.defaultFocusMin ?? 25) * 60_000)}</p>
              </TimerRing>
            )}
            <div className="flex-1 min-w-0 space-y-4">
              <div>
                <p className="text-[12px] text-muted">Current task</p>
                <p className="font-display text-[20px] font-semibold truncate">{a?.taskTitle ?? (a ? 'No specific task' : 'Nothing in progress')}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {a ? <Badge tone={a.timer.status === 'running' ? 'accent' : 'warn'}>{a.timer.status === 'running' ? 'Running' : 'Paused'}</Badge> : <Badge>Idle</Badge>}
                {a?.profileName && <Badge>{a.profileName}</Badge>}
              </div>
              <div className="flex items-center gap-2 text-[13px] text-muted">
                <AlarmClock className="size-4" /> {nextBreak}
              </div>
              <div className="flex gap-2 pt-1">
                {a ? (
                  <>
                    <Button
                      variant="secondary"
                      icon={a.timer.status === 'running' ? <Pause className="size-4" /> : <Play className="size-4" />}
                      onClick={async () => {
                        const s = await run(() => call(a.timer.status === 'running' ? 'session:pause' : 'session:resume'))
                        if (s) setSnapshot(s)
                      }}
                    >
                      {a.timer.status === 'running' ? 'Pause' : 'Resume'}
                    </Button>
                    <Button variant="ghost" onClick={() => navigate('focus')}>
                      Open focus mode <ArrowRight className="size-4" />
                    </Button>
                  </>
                ) : (
                  <Button variant="accent-soft" icon={<Timer className="size-4" />} onClick={() => openSetup(true)}>
                    Set up a session
                  </Button>
                )}
              </div>
            </div>
          </div>
        </Card>

        {/* Right column: music + blocking */}
        <div className="col-span-5 max-[1200px]:col-span-12 grid gap-5 content-start">
          {spotify?.connected || playback?.track ? (
            <NowPlayingCard />
          ) : (
            <Card className="p-5 flex items-center gap-4">
              <div className="size-12 rounded-2xl bg-accent/12 text-accent grid place-items-center">
                <Music2 className="size-5" />
              </div>
              <div className="flex-1">
                <p className="font-semibold">Spotify not connected</p>
                <p className="text-[12px] text-muted">Control your focus music without leaving FocusFlow.</p>
              </div>
              <Button size="sm" onClick={() => navigate('spotify')}>
                Connect
              </Button>
            </Card>
          )}
          <Card className="p-5">
            <SectionTitle action={<button className="text-[12px] text-muted hover:text-fg" onClick={() => navigate('blocking')}>Manage</button>}>Blocking profile</SectionTitle>
            {activeProfile ? (
              <div className="flex items-center gap-4">
                {(() => {
                  const Icon = PROFILE_ICONS[activeProfile.icon] ?? Target
                  return (
                    <div className="size-12 rounded-2xl bg-card-2 border border-line grid place-items-center">
                      <Icon className="size-5" />
                    </div>
                  )
                })()}
                <div className="flex-1 min-w-0">
                  <p className="font-semibold">{activeProfile.name}</p>
                  <p className="text-[12px] text-muted">
                    {MODE_INFO[activeProfile.blockingMode].label} · {activeProfile.blockedAppIds.length} blocked · {activeProfile.allowedAppIds.length} allowed
                  </p>
                </div>
                {a?.timer.status === 'running' && a.timer.phase === 'focus' && a.blockingMode !== 'off' ? (
                  <Badge tone="accent">
                    <ShieldBan className="size-3" /> Active
                  </Badge>
                ) : (
                  <Badge>Standby</Badge>
                )}
              </div>
            ) : (
              <Skeleton className="h-12" />
            )}
            {blocker && !blocker.available && <p className="text-[12px] text-warn mt-3">Process monitoring is starting or unavailable on this system.</p>}
          </Card>
        </div>

        {/* Stat tiles */}
        <div className="col-span-12 grid grid-cols-4 max-[1100px]:grid-cols-2 gap-5">
          <StatTile label="Focus today" value={formatDuration(todayMs)} sub={`${Math.round(goalPct * 100)}% of ${formatDuration(goalMs)} goal`} icon={<Timer className="size-4" />} tone="accent" />
          <StatTile label="Sessions completed" value={dash.data?.todayCompletedSessions ?? '–'} sub="Today" icon={<Target className="size-4" />} tone="purple" />
          <StatTile label="Tasks completed" value={dash.data?.tasksCompletedToday ?? '–'} sub="Today" icon={<CheckCircle2 className="size-4" />} />
          <StatTile label="Streak" value={`${dash.data?.streakDays ?? 0} ${dash.data?.streakDays === 1 ? 'day' : 'days'}`} sub="Days with a completed session" icon={<Flame className="size-4" />} tone="warn" />
        </div>

        {/* Today's tasks */}
        <Card className="col-span-8 max-[1200px]:col-span-12 p-5">
          <SectionTitle action={<button className="text-[12px] text-muted hover:text-fg" onClick={() => navigate('tasks')}>All tasks</button>}>Today's tasks</SectionTitle>
          {dash.loading && !dash.data ? (
            <div className="space-y-2">
              <Skeleton className="h-11" />
              <Skeleton className="h-11" />
            </div>
          ) : dash.data?.todaysTasks.length ? (
            <ul className="divide-y divide-line">
              {dash.data.todaysTasks.map((t) => (
                <li key={t.id} className="flex items-center gap-3 py-2.5">
                  <button
                    aria-label={t.status === 'completed' ? 'Mark as not done' : 'Mark as done'}
                    onClick={async () => {
                      await run(() => call('tasks:update', { id: t.id, patch: { status: t.status === 'completed' ? 'todo' : 'completed' } }))
                      dash.reload()
                    }}
                    className="text-muted hover:text-accent"
                  >
                    {t.status === 'completed' ? <CheckCircle2 className="size-5 text-accent" /> : <Circle className="size-5" />}
                  </button>
                  <span className={cx('flex-1 truncate', t.status === 'completed' && 'line-through text-faint')}>{t.title}</span>
                  {t.deadline && t.status !== 'completed' && (
                    <span className={cx('text-[12px] flex items-center gap-1', t.deadline < Date.now() ? 'text-danger' : 'text-muted')}>
                      <CalendarClock className="size-3.5" />
                      {new Date(t.deadline).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  )}
                  {t.status === 'in_progress' && <Badge tone="accent">In progress</Badge>}
                  <span className="text-[12px] text-faint tabular w-14 text-right">{formatDuration(t.actualMs)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={<CheckCircle2 className="size-6" />} title="Nothing planned for today" body="Plan tasks for today from the Tasks page, then pick one when you start a session." action={<Button size="sm" onClick={() => navigate('tasks')}>Plan your day</Button>} />
          )}
        </Card>

        {/* Daily progress */}
        <Card className="col-span-4 max-[1200px]:col-span-12 p-5 flex flex-col">
          <SectionTitle>Daily progress</SectionTitle>
          <div className="flex-1 flex flex-col items-center justify-center gap-3 py-2">
            <div className="relative size-36">
              <svg viewBox="0 0 100 100" className="size-full -rotate-90">
                <circle cx="50" cy="50" r="42" fill="none" stroke="var(--ring-track)" strokeWidth="9" />
                <motion.circle cx="50" cy="50" r="42" fill="none" stroke="var(--accent)" strokeWidth="9" strokeLinecap="round" strokeDasharray={2 * Math.PI * 42} initial={{ strokeDashoffset: 2 * Math.PI * 42 }} animate={{ strokeDashoffset: 2 * Math.PI * 42 * (1 - goalPct) }} transition={{ duration: 1, ease: 'easeOut' }} />
              </svg>
              <div className="absolute inset-0 grid place-items-center text-center">
                <div>
                  <p className="font-display text-[28px] font-semibold tabular leading-none">{Math.round(goalPct * 100)}%</p>
                  <p className="text-[11px] text-muted mt-1">of daily goal</p>
                </div>
              </div>
            </div>
            <p className="text-[13px] text-muted text-center">
              {goalPct >= 1 ? 'Goal reached. Anything more is a bonus.' : `${formatDuration(goalMs - todayMs)} of completed focus to go.`}
            </p>
          </div>
        </Card>
      </div>
    </div>
  )
}
