import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { Component, useEffect, type ReactNode } from 'react'
import { call } from '@/lib/api'
import { PlaybackProvider } from '@/lib/playback'
import { useStore, VIEWS, type View } from '@/lib/store'
import { MiniPlayer } from '@/components/Player'
import { FocusSetupDialog, RecoveryDialog, SessionSummaryDialog } from '@/components/SessionDialogs'
import { Sidebar } from '@/components/Shell'
import { Button, Callout, Spinner, Toasts } from '@/components/ui'
import { Logo } from '@/components/visuals'
import { BlockingScreen } from '@/screens/Blocking'
import { Dashboard } from '@/screens/Dashboard'
import { FocusScreen } from '@/screens/Focus'
import { HistoryScreen } from '@/screens/History'
import { Onboarding } from '@/screens/Onboarding'
import { SettingsScreen } from '@/screens/Settings'
import { SpotifyScreen } from '@/screens/Spotify'
import { StatsScreen } from '@/screens/Stats'
import { TasksScreen } from '@/screens/Tasks'

const SCREENS: Record<View, () => ReactNode> = {
  dashboard: () => <Dashboard />,
  focus: () => <FocusScreen />,
  tasks: () => <TasksScreen />,
  spotify: () => <SpotifyScreen />,
  blocking: () => <BlockingScreen />,
  stats: () => <StatsScreen />,
  history: () => <HistoryScreen />,
  settings: () => <SettingsScreen />
}

export function App() {
  const { ready, settings, view, navigate, info, openSetup, snapshot } = useStore()

  // Keyboard navigation: Ctrl+1..8 switches pages, Ctrl+N opens session setup.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.altKey) return
      const n = Number(e.key)
      if (n >= 1 && n <= VIEWS.length) {
        e.preventDefault()
        navigate(VIEWS[n - 1]!)
      } else if (e.key.toLowerCase() === 'n' && !snapshot?.active) {
        e.preventDefault()
        openSetup(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate, openSetup, snapshot])

  if (!ready || !settings) {
    return (
      <div className="h-full grid place-items-center">
        <div className="flex flex-col items-center gap-4">
          <Logo size={56} />
          <Spinner />
        </div>
      </div>
    )
  }

  if (!settings.onboarded) {
    return (
      <div className="h-full flex flex-col">
        <div className="h-11 drag shrink-0" />
        <div className="flex-1 min-h-0">
          <Onboarding />
        </div>
        <Toasts />
      </div>
    )
  }

  return (
    <PlaybackProvider>
      <div className="h-full flex flex-col">
        <div className="flex-1 min-h-0 flex">
          <Sidebar />
          <main className="flex-1 min-w-0 flex flex-col">
            <div className="h-11 drag shrink-0" />
            {(info?.dbError || (info?.configErrors.length ?? 0) > 0) && (
              <div className="px-8 pb-3 space-y-2">
                {info?.dbError && (
                  <Callout tone="danger" title="Database unavailable" action={<Button size="sm" onClick={() => call('app:openUserData')}>Open data folder</Button>}>
                    {info.dbError}
                  </Callout>
                )}
                {info?.configErrors.map((e) => (
                  <Callout key={e} tone="warn" title="A setting was reset">
                    {e}
                  </Callout>
                ))}
              </div>
            )}
            <div className="flex-1 min-h-0 overflow-y-auto">
              <AnimatePresence mode="wait">
                <motion.div key={view} className="h-full" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}>
                  <ScreenBoundary key={view}>{SCREENS[view]()}</ScreenBoundary>
                </motion.div>
              </AnimatePresence>
            </div>
          </main>
        </div>
        <MiniPlayer />
      </div>
      <FocusSetupDialog />
      <SessionSummaryDialog />
      <RecoveryDialog />
      <Toasts />
    </PlaybackProvider>
  )
}

/** Keeps one broken screen from taking down the app (and the running timer). */
class ScreenBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  override render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="h-full grid place-items-center p-8">
        <div className="card p-8 max-w-md text-center">
          <div className="size-12 rounded-2xl bg-danger/12 text-danger grid place-items-center mx-auto mb-4">
            <AlertTriangle className="size-6" />
          </div>
          <h2 className="font-display text-[20px] font-semibold">This page hit a problem</h2>
          <p className="text-muted text-[13px] mt-2 break-words">{this.state.error.message}</p>
          <p className="text-faint text-[12px] mt-2">Your timer and data are safe — they run in the background process.</p>
          <Button className="mt-5" icon={<RefreshCw className="size-4" />} onClick={() => this.setState({ error: null })}>
            Try again
          </Button>
        </div>
      </div>
    )
  }
}
