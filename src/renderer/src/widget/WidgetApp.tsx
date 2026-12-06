import { motion, useAnimationControls } from 'framer-motion'
import { useCallback, useEffect, useState } from 'react'
import { call } from '@/lib/api'
import { CompactIcon } from './CompactIcon'
import { ExpandedWidget } from './ExpandedWidget'
import { useWidgetData } from './useWidgetData'

/** Matches the icon's visible radius, so the reveal starts exactly on the icon. */
const ICON_R = 30
const DURATION = 0.24

/**
 * The floating widget window (#mini). The native window is resized by the
 * main process; this component only animates *inside* it:
 *  - expand:   window grows first (transparent, invisible), then the content
 *              is revealed by a circle growing out of the icon;
 *  - collapse: the circle shrinks back onto the icon, then the window shrinks.
 * The icon never moves on screen, so there's no drift and no flicker.
 */
export function WidgetApp() {
  const data = useWidgetData()
  const reveal = useAnimationControls()
  const [busy, setBusy] = useState(false)
  const [appear, setAppear] = useState(0)
  const mode = data.widget?.mode ?? 'compact'
  const ox = data.widget?.originX ?? 38
  const oy = data.widget?.originY ?? 38

  useEffect(() => {
    document.documentElement.classList.add('mini')
    // Replay the appear animation whenever the window is shown again.
    const onVis = () => document.visibilityState === 'visible' && setAppear((n) => n + 1)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  const expand = useCallback(async () => {
    if (busy) return
    setBusy(true)
    try {
      const st = await call('widget:setMode', 'expanded')
      reveal.set({ clipPath: `circle(${ICON_R}px at ${st.originX}px ${st.originY}px)` })
      data.setWidget(st)
    } finally {
      setBusy(false)
    }
  }, [busy, data, reveal])

  const collapse = useCallback(async () => {
    if (busy) return
    setBusy(true)
    try {
      await reveal.start({ clipPath: `circle(${ICON_R}px at ${ox}px ${oy}px)`, transition: { duration: DURATION * 0.85, ease: [0.4, 0, 1, 1] } })
      data.setWidget(await call('widget:setMode', 'compact'))
    } finally {
      setBusy(false)
    }
  }, [busy, data, reveal, ox, oy])

  // Reveal after the expanded content has mounted in the already-resized window.
  useEffect(() => {
    if (mode !== 'expanded') return
    void reveal.start({ clipPath: `circle(150% at ${ox}px ${oy}px)`, transition: { duration: DURATION, ease: [0, 0, 0.2, 1] } })
  }, [mode, ox, oy, reveal])

  if (!data.widget) return null
  return (
    <div key={appear} className="ff-appear h-full w-full">
      {mode === 'compact' ? (
        <CompactIcon data={data} onExpand={expand} />
      ) : (
        <motion.div animate={reveal} initial={{ clipPath: `circle(${ICON_R}px at ${ox}px ${oy}px)` }} className="w-full">
          <ExpandedWidget data={data} onCollapse={collapse} />
        </motion.div>
      )}
    </div>
  )
}
