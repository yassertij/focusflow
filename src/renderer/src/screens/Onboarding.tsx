import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, Check, Music2, ShieldBan, Timer } from 'lucide-react'
import { useState } from 'react'
import { PRESETS } from '@shared/timer'
import type { DiscoveredApp } from '@shared/types'
import { call } from '@/lib/api'
import { useAction, useLoad, useStore } from '@/lib/store'
import { Badge, Button, cx, Spinner } from '@/components/ui'
import { GenreDisc, Logo, TimerRing } from '@/components/visuals'
import { AppIcon } from './Blocking'

/** First-run welcome: pick a rhythm, optionally choose distracting apps, optionally Spotify. */
export function Onboarding() {
  const { updateSettings, navigate, toast } = useStore()
  const run = useAction()
  const [step, setStep] = useState(0)
  const [minutes, setMinutes] = useState(25)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [saving, setSaving] = useState(false)
  const found = useLoad(() => (step === 2 ? call('apps:discover', { refresh: false }) : Promise.resolve([] as DiscoveredApp[])), [step])
  const distracting = (found.data ?? []).filter((a) => a.likelyDistracting)

  const finish = async (goSpotify: boolean) => {
    setSaving(true)
    await run(async () => {
      await updateSettings({ defaultFocusMin: minutes })
      if (picked.size) {
        const profiles = await call('profiles:list')
        const added = []
        for (const a of distracting.filter((x) => picked.has(x.exePath))) {
          try {
            added.push(await call('apps:add', { name: a.name, exePath: a.exePath }))
          } catch {
            /* skip apps that moved */
          }
        }
        // Block the chosen apps in the focus-heavy built-in profiles; the user can change this any time.
        for (const p of profiles.filter((x) => x.builtin && x.name !== 'Custom Profile')) {
          await call('profiles:save', { ...p, blockedAppIds: [...new Set([...p.blockedAppIds, ...added.map((a) => a.id)])] })
        }
      }
      await updateSettings({ onboarded: true })
    })
    setSaving(false)
    if (picked.size) toast({ kind: 'success', title: `${picked.size} app(s) will be blocked during focus`, message: 'Fine-tune it any time under App Blocking.' })
    navigate(goSpotify ? 'spotify' : 'dashboard')
  }

  return (
    <div className="h-full grid place-items-center p-8 relative overflow-hidden">
      <div className="absolute -top-40 left-1/2 -translate-x-1/2 size-[640px] rounded-full bg-accent/10 blur-[120px] pointer-events-none" />
      <div className="relative w-full max-w-2xl">
        <div className="flex justify-center gap-2 mb-8">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={cx('h-1.5 rounded-full transition-all', i === step ? 'w-8 bg-accent' : i < step ? 'w-4 bg-accent/50' : 'w-4 bg-line-strong')} />
          ))}
        </div>
        <AnimatePresence mode="wait">
          <motion.div key={step} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.22 }} className="card p-10 text-center">
            {step === 0 && (
              <>
                <div className="flex justify-center mb-6">
                  <Logo size={72} />
                </div>
                <h1 className="font-display text-[34px] font-semibold tracking-tight">Welcome to FocusFlow</h1>
                <p className="text-muted mt-3 leading-relaxed max-w-md mx-auto">A calm place to do deep work: a precise focus timer, your tasks, your music, and guard rails against distracting apps — all stored locally on this PC.</p>
                <div className="grid grid-cols-3 gap-3 mt-8 text-left">
                  {[
                    [Timer, 'Focus timer', 'Pomodoro or custom, survives restarts'],
                    [ShieldBan, 'App blocking', 'You choose what is off-limits'],
                    [Music2, 'Spotify', 'Your focus playlist, one click away']
                  ].map(([Icon, t, d]) => {
                    const I = Icon as typeof Timer
                    return (
                      <div key={t as string} className="surface p-4">
                        <I className="size-5 text-accent mb-2" />
                        <p className="font-semibold text-[13px]">{t as string}</p>
                        <p className="text-[12px] text-muted mt-0.5">{d as string}</p>
                      </div>
                    )
                  })}
                </div>
                <Button variant="primary" size="lg" className="mt-8" onClick={() => setStep(1)}>
                  Get started <ArrowRight className="size-4" />
                </Button>
              </>
            )}

            {step === 1 && (
              <>
                <h2 className="font-display text-[26px] font-semibold">Choose your rhythm</h2>
                <p className="text-muted mt-2">Your default focus length. Change it per session or per profile any time.</p>
                <div className="flex justify-center my-6">
                  <TimerRing progress={0} size={200} stroke={10} paused>
                    <p className="font-display text-[44px] font-semibold tabular">{minutes}:00</p>
                  </TimerRing>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {PRESETS.map((p) => (
                    <button key={p.id} onClick={() => setMinutes(p.minutes)} className={cx('p-3 rounded-2xl border transition', minutes === p.minutes ? 'border-accent/60 bg-accent/10' : 'border-line bg-card-2 hover:border-line-strong')}>
                      <p className="font-display text-[20px] font-semibold">{p.minutes}m</p>
                      <p className="text-[11px] text-muted">{p.label}</p>
                    </button>
                  ))}
                </div>
                <Button variant="primary" size="lg" className="mt-8" onClick={() => setStep(2)}>
                  Continue <ArrowRight className="size-4" />
                </Button>
              </>
            )}

            {step === 2 && (
              <>
                <h2 className="font-display text-[26px] font-semibold">Anything that pulls you away?</h2>
                <p className="text-muted mt-2">Pick apps to block during focus sessions. Only what you select is restricted — skip this if you prefer.</p>
                <div className="mt-6 text-left surface divide-y divide-line max-h-72 overflow-y-auto">
                  {found.loading ? (
                    <div className="p-8 flex justify-center">
                      <Spinner />
                    </div>
                  ) : distracting.length === 0 ? (
                    <p className="p-6 text-center text-muted text-[13px]">No games, chat or entertainment apps found in your Start menu. You can add any .exe later under App Blocking.</p>
                  ) : (
                    distracting.map((a) => (
                      <label key={a.exePath} className="flex items-center gap-3 px-4 py-2.5 cursor-pointer hover:bg-card-2/40">
                        <input
                          type="checkbox"
                          className="size-4 accent-[var(--accent)]"
                          checked={picked.has(a.exePath)}
                          onChange={() =>
                            setPicked((s) => {
                              const n = new Set(s)
                              if (n.has(a.exePath)) n.delete(a.exePath)
                              else n.add(a.exePath)
                              return n
                            })
                          }
                        />
                        <AppIcon path={a.exePath} size={28} />
                        <span className="flex-1 font-semibold text-[13px]">{a.name}</span>
                        <Badge>{a.category}</Badge>
                      </label>
                    ))
                  )}
                </div>
                <div className="flex justify-center gap-3 mt-8">
                  <Button variant="ghost" size="lg" onClick={() => { setPicked(new Set()); setStep(3) }}>
                    Skip
                  </Button>
                  <Button variant="primary" size="lg" onClick={() => setStep(3)}>
                    {picked.size ? `Block ${picked.size} app${picked.size > 1 ? 's' : ''}` : 'Continue'} <ArrowRight className="size-4" />
                  </Button>
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <div className="flex justify-center gap-3 mb-6">
                  <GenreDisc genre="lofi" size={76} />
                  <GenreDisc genre="deep" size={76} />
                  <GenreDisc genre="classical" size={76} />
                </div>
                <h2 className="font-display text-[26px] font-semibold">Bring your music</h2>
                <p className="text-muted mt-2 max-w-md mx-auto">Connect Spotify to see what's playing, control playback and start a focus playlist automatically. Optional — FocusFlow works fully without it.</p>
                <div className="flex justify-center gap-3 mt-8">
                  <Button variant="ghost" size="lg" loading={saving} onClick={() => finish(false)}>
                    Maybe later
                  </Button>
                  <Button variant="primary" size="lg" loading={saving} icon={<Check className="size-4" />} onClick={() => finish(true)}>
                    Set up Spotify
                  </Button>
                </div>
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}
