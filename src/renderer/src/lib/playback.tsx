import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { ChannelInput } from '@shared/ipc'
import type { SpotifyPlayback } from '@shared/types'
import { ApiError, call } from './api'
import { useStore } from './store'

interface PlaybackCtx {
  playback: SpotifyPlayback | null
  error: { message: string; code?: string } | null
  busy: boolean
  refresh: () => Promise<void>
  control: (c: ChannelInput<'spotify:control'>) => Promise<void>
  mediaKey: (k: 'playpause' | 'next' | 'previous') => Promise<void>
}

const Ctx = createContext<PlaybackCtx | null>(null)

/** Polls Spotify playback while connected and the window is visible. */
export function PlaybackProvider({ children }: { children: ReactNode }) {
  const { spotify, toast } = useStore()
  const [playback, setPlayback] = useState<SpotifyPlayback | null>(null)
  const [error, setError] = useState<PlaybackCtx['error']>(null)
  const [busy, setBusy] = useState(false)
  const connected = !!spotify?.connected

  // Always poll: without a Spotify login, track info still comes from the
  // Spotify desktop app through Windows' media session.
  const refresh = useCallback(async () => {
    try {
      setPlayback(await call('spotify:playback'))
      setError(null)
    } catch (e) {
      const err = e as ApiError
      setError({ message: err.message, code: err.code })
    }
  }, [connected])

  useEffect(() => {
    void refresh()
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, 4000)
    return () => clearInterval(id)
  }, [connected, refresh])

  const control = useCallback(
    async (c: ChannelInput<'spotify:control'>) => {
      setBusy(true)
      // Optimistic update so the UI feels instant.
      setPlayback((p) => {
        if (!p) return p
        if (c.action === 'play') return { ...p, isPlaying: true, fetchedAt: Date.now() }
        if (c.action === 'pause') return { ...p, isPlaying: false, progressMs: p.progressMs + (p.isPlaying ? Date.now() - p.fetchedAt : 0), fetchedAt: Date.now() }
        if (c.action === 'shuffle') return { ...p, shuffle: c.value }
        if (c.action === 'repeat') return { ...p, repeat: c.value }
        if (c.action === 'seek') return { ...p, progressMs: c.value, fetchedAt: Date.now() }
        if (c.action === 'volume' && p.device) return { ...p, device: { ...p.device, volume: c.value } }
        return p
      })
      try {
        const next = await call('spotify:control', c)
        if (next) setPlayback(next)
        setError(null)
      } catch (e) {
        const err = e as ApiError
        setError({ message: err.message, code: err.code })
        toast({ kind: 'warning', title: 'Spotify', message: err.message })
        void refresh()
      } finally {
        setBusy(false)
      }
    },
    [refresh, toast]
  )

  const mediaKey = useCallback(
    async (k: 'playpause' | 'next' | 'previous') => {
      try {
        await call('spotify:mediaKey', k)
        setTimeout(() => void refresh(), 800)
      } catch (e) {
        toast({ kind: 'error', title: 'Media key failed', message: (e as Error).message })
      }
    },
    [refresh, toast]
  )

  const value = useMemo(() => ({ playback, error, busy, refresh, control, mediaKey }), [playback, error, busy, refresh, control, mediaKey])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function usePlayback() {
  const c = useContext(Ctx)
  if (!c) throw new Error('PlaybackProvider missing')
  return c
}

export function liveProgress(p: SpotifyPlayback, now: number) {
  const ms = p.isPlaying ? p.progressMs + (now - p.fetchedAt) : p.progressMs
  return Math.min(p.track?.durationMs ?? ms, ms)
}

export function mmss(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
