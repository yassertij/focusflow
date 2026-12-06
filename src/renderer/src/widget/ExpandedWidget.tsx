import { AnimatePresence, motion } from 'framer-motion'
import { Minimize2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { call } from '@/lib/api'
import { AudioSection } from './AudioSection'
import { SpotifySection } from './SpotifySection'
import { TimerSection } from './TimerSection'
import type { WidgetData } from './useWidgetData'

/** Full widget: timer header, system volume, Spotify. Reports its height so the native window fits it exactly. */
export function ExpandedWidget({ data, onCollapse }: { data: WidgetData; onCollapse: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)
  const showSpotify = data.settings?.widgetShowSpotify ?? true

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const report = () => void call('mini:setHeight', Math.min(400, Math.max(60, Math.ceil(el.getBoundingClientRect().height)))).catch(() => undefined)
    report()
    const ro = new ResizeObserver(report)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    if (!error) return
    const t = setTimeout(() => setError(null), 4000)
    return () => clearTimeout(t)
  }, [error])

  return (
    <div ref={ref} className="w-full p-2">
      <div
        className="ff-card relative w-full rounded-[26px] overflow-hidden"
        onContextMenu={(e) => {
          if ((e.target as HTMLElement).closest('input,button')) return
          e.preventDefault()
          void call('widget:menu')
        }}
      >
        <div className="ff-card-glow" aria-hidden />
        {/* Header: draggable background, interactive children opt out with .no-drag */}
        <div className="drag relative flex items-center gap-2 px-3.5 pt-3 pb-2.5">
          <div className="flex-1 min-w-0">
            <TimerSection data={data} onError={setError} />
          </div>
          <button onClick={onCollapse} aria-label="Réduire en icône" title="Réduire en icône" className="no-drag ff-btn size-8 rounded-full grid place-items-center text-muted shrink-0 self-start">
            <Minimize2 className="size-4" />
          </button>
        </div>

        <div className="relative mx-3.5 border-t border-line" />
        <div className="relative px-3.5 py-2">
          <AudioSection data={data} onError={setError} />
        </div>

        <AnimatePresence initial={false}>
          {showSpotify && (
            <motion.div key="spotify" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="relative overflow-hidden">
              <div className="mx-3.5 border-t border-line" />
              <div className="px-3.5 pt-2.5 pb-3">
                <SpotifySection data={data} onError={setError} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {error && (
            <motion.p initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="relative px-4 pb-2.5 text-[11.5px] text-warn truncate" title={error}>
              {error}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
