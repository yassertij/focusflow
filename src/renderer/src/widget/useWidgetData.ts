import { useCallback, useEffect, useState } from 'react'
import type { AudioState, SessionSnapshot, Settings, SpotifyPlayback, SpotifyStatus, WidgetState } from '@shared/types'
import { call, subscribe } from '@/lib/api'

/**
 * Everything the floating widget shows, kept in sync with the main process.
 * Polling is light: playback every 3 s, volume every 2.5 s only while expanded
 * (both are also pushed by events whenever something changes them).
 */
export function useWidgetData() {
  const [snap, setSnap] = useState<SessionSnapshot | null>(null)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [spotify, setSpotify] = useState<SpotifyStatus | null>(null)
  const [playback, setPlayback] = useState<SpotifyPlayback | null>(null)
  const [audio, setAudio] = useState<AudioState | null>(null)
  const [widget, setWidget] = useState<WidgetState | null>(null)

  useEffect(() => {
    void call('session:snapshot').then(setSnap)
    void call('settings:get').then(setSettings)
    void call('spotify:status').then(setSpotify)
    void call('audio:get').then(setAudio).catch(() => undefined)
    void call('widget:state').then(setWidget)
    const offs = [
      subscribe('session:changed', setSnap),
      subscribe('settings:changed', setSettings),
      subscribe('spotify:changed', setSpotify),
      subscribe('audio:changed', setAudio),
      subscribe('widget:mode', setWidget)
    ]
    return () => offs.forEach((o) => o())
  }, [])

  const refreshPlayback = useCallback(async () => {
    try {
      setPlayback(await call('spotify:playback'))
    } catch {
      setPlayback(null)
    }
  }, [])

  const expanded = widget?.mode === 'expanded'
  const showSpotify = settings?.widgetShowSpotify ?? true

  useEffect(() => {
    if (!expanded || !showSpotify) return
    void refreshPlayback()
    const id = setInterval(() => void refreshPlayback(), 3000)
    return () => clearInterval(id)
  }, [expanded, showSpotify, refreshPlayback])

  useEffect(() => {
    if (!expanded) return
    const id = setInterval(() => void call('audio:get').catch(() => undefined), 2500)
    return () => clearInterval(id)
  }, [expanded])

  // Theme and accent follow the app settings.
  useEffect(() => {
    if (!settings) return
    const root = document.documentElement
    const dark = settings.theme === 'dark' || (settings.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
    root.dataset.theme = dark ? 'dark' : 'light'
    root.style.setProperty('--accent', settings.accent)
  }, [settings])

  return { snap, setSnap, settings, spotify, playback, setPlayback, refreshPlayback, audio, setAudio, widget, setWidget }
}

export type WidgetData = ReturnType<typeof useWidgetData>
