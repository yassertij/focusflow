import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { AppInfo, BlockerStatus, SessionSnapshot, SessionSummary, Settings, SpotifyStatus } from '@shared/types'
import { setLocale } from '@shared/i18n'
import { call, subscribe } from './api'

export type View = 'dashboard' | 'focus' | 'tasks' | 'spotify' | 'blocking' | 'stats' | 'history' | 'settings'
export const VIEWS: View[] = ['dashboard', 'focus', 'tasks', 'spotify', 'blocking', 'stats', 'history', 'settings']

export interface Toast {
  id: number
  kind: 'info' | 'success' | 'warning' | 'error'
  title: string
  message?: string
}

interface Store {
  ready: boolean
  info: AppInfo | null
  settings: Settings | null
  updateSettings: (patch: Partial<Settings>) => Promise<void>
  snapshot: SessionSnapshot | null
  setSnapshot: (s: SessionSnapshot) => void
  summary: SessionSummary | null
  clearSummary: () => void
  spotify: SpotifyStatus | null
  setSpotify: (s: SpotifyStatus) => void
  blocker: BlockerStatus | null
  view: View
  navigate: (v: View) => void
  setupOpen: boolean
  openSetup: (open: boolean) => void
  toasts: Toast[]
  toast: (t: Omit<Toast, 'id'>) => void
  dismissToast: (id: number) => void
  /** Bumped whenever data that lists depend on changes. */
  dataVersion: number
  bump: () => void
}

const Ctx = createContext<Store | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [snapshot, setSnapshot] = useState<SessionSnapshot | null>(null)
  const [summary, setSummary] = useState<SessionSummary | null>(null)
  const [spotify, setSpotify] = useState<SpotifyStatus | null>(null)
  const [blocker, setBlocker] = useState<BlockerStatus | null>(null)
  const [view, setView] = useState<View>('dashboard')
  const [setupOpen, setSetupOpen] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [dataVersion, setDataVersion] = useState(0)
  const toastId = useRef(0)

  const toast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = ++toastId.current
    setToasts((xs) => [...xs.slice(-3), { ...t, id }])
    setTimeout(() => setToasts((xs) => xs.filter((x) => x.id !== id)), t.kind === 'error' ? 8000 : 4500)
  }, [])

  const navigate = useCallback((v: View) => {
    setView(v)
    void call('app:setView', v).catch(() => undefined)
  }, [])

  useEffect(() => {
    void (async () => {
      const [i, s, snap, sp, bl] = await Promise.all([call('app:info'), call('settings:get'), call('session:snapshot'), call('spotify:status'), call('blocker:status')])
      setInfo(i)
      setSettings(s)
      setLocale(s.locale)
      setSnapshot(snap)
      setSpotify(sp)
      setBlocker(bl)
      if (snap.active) setView('focus')
      else if (s.restoreLastView && VIEWS.includes(s.lastView as View)) setView(s.lastView as View)
      setReady(true)
    })()
    const offs = [
      subscribe('session:changed', (s) => {
        setSnapshot(s)
        setDataVersion((v) => v + 1)
      }),
      subscribe('session:summary', (s) => setSummary(s)),
      subscribe('spotify:changed', setSpotify),
      subscribe('blocker:changed', setBlocker),
      subscribe('settings:changed', setSettings),
      subscribe('blocker:blocked', (b) =>
        toast({ kind: 'warning', title: `${b.appName} blocked`, message: b.action === 'warned' ? 'It is on your block list for this session.' : 'Closed — stay with it, you are doing great.' })
      ),
      subscribe('app:error', (e) => toast({ kind: 'error', title: e.title, message: e.message })),
      subscribe('nav', (target) => {
        if (target === 'focus:setup') setSetupOpen(true)
        else if (VIEWS.includes(target as View)) setView(target as View)
      })
    ]
    return () => offs.forEach((off) => off())
  }, [toast])

  // Apply theme, accent and density to the document.
  useEffect(() => {
    if (!settings) return
    const root = document.documentElement
    const apply = () => {
      const dark = settings.theme === 'dark' || (settings.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
      root.dataset.theme = dark ? 'dark' : 'light'
    }
    apply()
    root.style.setProperty('--accent', settings.accent)
    root.dataset.density = settings.density
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [settings])

  const updateSettings = useCallback(async (patch: Partial<Settings>) => {
    const next = await call('settings:update', patch)
    setSettings(next)
    setLocale(next.locale)
  }, [])

  const value = useMemo<Store>(
    () => ({
      ready,
      info,
      settings,
      updateSettings,
      snapshot,
      setSnapshot,
      summary,
      clearSummary: () => setSummary(null),
      spotify,
      setSpotify,
      blocker,
      view,
      navigate,
      setupOpen,
      openSetup: setSetupOpen,
      toasts,
      toast,
      dismissToast: (id) => setToasts((xs) => xs.filter((x) => x.id !== id)),
      dataVersion,
      bump: () => setDataVersion((v) => v + 1)
    }),
    [ready, info, settings, updateSettings, snapshot, summary, spotify, blocker, view, navigate, setupOpen, toasts, toast, dataVersion]
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('StoreProvider missing')
  return s
}

/** Re-render every `ms` while `active` — used for live clocks. */
export function useNow(active: boolean, ms = 250): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [active, ms])
  return active ? now : Date.now()
}

/** Load async data, reloading when deps change. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]): { data: T | null; error: string | null; loading: boolean; reload: () => void } {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [n, setN] = useState(0)
  useEffect(() => {
    let alive = true
    setLoading(true)
    fn()
      .then((d) => {
        if (!alive) return
        setData(d)
        setError(null)
      })
      .catch((e: Error) => alive && setError(e.message))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n])
  return { data, error, loading, reload: () => setN((x) => x + 1) }
}

/** Wrap an action: shows an error toast instead of throwing. */
export function useAction() {
  const { toast } = useStore()
  return useCallback(
    async <T,>(fn: () => Promise<T>, success?: string): Promise<T | undefined> => {
      try {
        const r = await fn()
        if (success) toast({ kind: 'success', title: success })
        return r
      } catch (e) {
        toast({ kind: 'error', title: 'Something went wrong', message: (e as Error).message })
        return undefined
      }
    },
    [toast]
  )
}
