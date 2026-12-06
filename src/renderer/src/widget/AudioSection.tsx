import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown, Settings2, Volume, Volume1, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { call } from '@/lib/api'
import { cx } from '@/components/ui'
import type { WidgetData } from './useWidgetData'

/**
 * Real Windows volume (default output device, Core Audio): mute button whose
 * icon follows the level, a 0–100 % slider and a small panel with presets and
 * the Windows sound settings.
 */
export function AudioSection({ data, onError }: { data: WidgetData; onError: (m: string) => void }) {
  const audio = data.audio
  const [local, setLocal] = useState<number | null>(null)
  const [more, setMore] = useState(false)
  const lastSent = useRef(0)
  const timer = useRef<number | null>(null)

  // Drop the local value once the system confirms it.
  useEffect(() => {
    if (local !== null && audio && audio.volume === local) setLocal(null)
  }, [audio, local])

  const available = !!audio?.available
  const volume = local ?? audio?.volume ?? 0
  const muted = !!audio?.muted
  const Icon = muted || volume === 0 ? VolumeX : volume < 34 ? Volume : volume < 67 ? Volume1 : Volume2

  const send = (v: number) => {
    // Throttled while dragging (~16 writes/s); the last value always wins.
    const now = Date.now()
    if (timer.current) clearTimeout(timer.current)
    const go = () => {
      lastSent.current = Date.now()
      call('audio:setVolume', v)
        .then(data.setAudio)
        .catch((e: Error) => onError(e.message))
    }
    if (now - lastSent.current > 60) go()
    else timer.current = window.setTimeout(go, 60)
  }

  const setVolume = (v: number) => {
    setLocal(v)
    send(v)
  }

  const toggleMute = () =>
    call('audio:setMuted', !muted)
      .then(data.setAudio)
      .catch((e: Error) => onError(e.message))

  if (!audio) return <div className="h-9" />
  if (!available)
    return (
      <div className="flex items-center gap-2 text-[12px] text-muted h-9">
        <VolumeX className="size-4" /> {audio.error ?? 'Contrôle du volume indisponible'}
      </div>
    )

  return (
    <div className="no-drag">
      <div className="flex items-center gap-2.5 h-9">
        <button onClick={toggleMute} aria-label={muted ? 'Activer le son' : 'Couper le son'} title={muted ? 'Activer le son' : 'Couper le son'} className={cx('ff-btn size-8 rounded-full grid place-items-center shrink-0', muted ? 'text-warn bg-warn/10' : 'text-fg')}>
          <motion.span key={Icon.displayName ?? String(muted)} initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.15 }}>
            <Icon className="size-[18px]" />
          </motion.span>
        </button>
        <input
          type="range"
          className="ff-range flex-1"
          min={0}
          max={100}
          value={muted ? 0 : volume}
          aria-label="Volume du système"
          style={{ ['--fill' as string]: `${muted ? 0 : volume}%` }}
          onChange={(e) => setVolume(Number(e.target.value))}
          onWheel={(e) => setVolume(Math.min(100, Math.max(0, volume + (e.deltaY < 0 ? 2 : -2))))}
        />
        <span className={cx('text-[12px] font-semibold tabular w-10 text-right transition-colors', muted ? 'text-warn' : 'text-muted')}>{muted ? 'Muet' : `${volume} %`}</span>
        <button onClick={() => setMore((m) => !m)} aria-expanded={more} aria-label="Plus de réglages audio" title="Plus de réglages audio" className="ff-btn size-8 rounded-full grid place-items-center text-muted shrink-0">
          <ChevronDown className={cx('size-4 transition-transform duration-200', more && 'rotate-180')} />
        </button>
      </div>
      <AnimatePresence initial={false}>
        {more && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.18, ease: 'easeOut' }} className="overflow-hidden">
            <div className="flex items-center gap-1.5 pt-1.5 pb-0.5">
              {[0, 25, 50, 75, 100].map((p) => (
                <button key={p} onClick={() => setVolume(p)} className={cx('ff-btn h-7 px-2.5 rounded-full text-[11px] font-semibold border', volume === p && !muted ? 'border-accent/50 text-accent bg-accent/10' : 'border-line text-muted')}>
                  {p} %
                </button>
              ))}
              <button onClick={() => void call('audio:openSettings')} className="ff-btn ml-auto h-7 px-2.5 rounded-full text-[11px] font-semibold border border-line text-muted inline-flex items-center gap-1.5">
                <Settings2 className="size-3.5" /> Paramètres audio
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
