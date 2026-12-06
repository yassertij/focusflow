import { useEffect, useRef } from 'react'
import { progress } from '@shared/timer'
import { call } from '@/lib/api'
import { useNow } from '@/lib/store'
import { cx } from '@/components/ui'
import { PlayPauseGlyph, ProgressRing } from './ProgressRing'
import type { WidgetData } from './useWidgetData'

const ICON = 60
const CENTER_HIT = 17 // radius (px) of the central play/pause button

/**
 * The 60 px floating icon. One element, three gestures:
 *  - click on the ring  → open the full widget
 *  - click in the centre → pause / resume (or open the widget when idle)
 *  - drag anywhere       → move it; right-click → context menu.
 * Dragging is done by the main process (not -webkit-app-region) so clicks still register.
 */
export function CompactIcon({ data, onExpand }: { data: WidgetData; onExpand: () => void }) {
  const a = data.snap?.active ?? null
  const running = a?.timer.status === 'running'
  const now = useNow(!!a, 500)
  const color = !a || a.timer.phase === 'focus' ? 'var(--accent)' : 'var(--accent-2)'
  const press = useRef<{ x: number; y: number; moved: boolean; inCenter: boolean } | null>(null)
  const hoverTimer = useRef<number | null>(null)
  const raf = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (hoverTimer.current) clearTimeout(hoverTimer.current)
      void call('widget:hover', false).catch(() => undefined)
    },
    []
  )

  const cancelHover = () => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current)
    hoverTimer.current = null
    void call('widget:hover', false).catch(() => undefined)
  }

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    cancelHover()
    const rect = e.currentTarget.getBoundingClientRect()
    const dx = e.clientX - (rect.left + rect.width / 2)
    const dy = e.clientY - (rect.top + rect.height / 2)
    press.current = { x: e.screenX, y: e.screenY, moved: false, inCenter: Math.hypot(dx, dy) <= CENTER_HIT }
    e.currentTarget.setPointerCapture(e.pointerId)
    void call('widget:dragStart')
  }

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = press.current
    if (!p) return
    if (!p.moved && Math.abs(e.screenX - p.x) + Math.abs(e.screenY - p.y) >= 4) p.moved = true
    if (p.moved && raf.current === null) {
      raf.current = requestAnimationFrame(() => {
        raf.current = null
        void call('widget:dragMove')
      })
    }
  }

  const onPointerUp = async (e: React.PointerEvent<HTMLDivElement>) => {
    const p = press.current
    press.current = null
    if (!p) return
    e.currentTarget.releasePointerCapture(e.pointerId)
    const moved = await call('widget:dragEnd')
    if (moved || p.moved) return
    if (p.inCenter && a) {
      data.setSnap(await call(running ? 'session:pause' : 'session:resume'))
    } else onExpand()
  }

  const state = a ? (running ? 'en cours' : 'en pause') : 'prêt'
  return (
    <div className="h-full w-full grid place-items-center select-none">
      <div
        role="button"
        tabIndex={0}
        aria-label={`FocusFlow — timer ${state}. Cliquez pour ouvrir, clic droit pour le menu.`}
        className={cx('ff-icon relative rounded-full grid place-items-center cursor-pointer', running && 'ff-icon-live')}
        style={{ width: ICON, height: ICON, ['--glow' as string]: color }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerEnter={() => {
          hoverTimer.current = window.setTimeout(() => void call('widget:hover', true), 350)
        }}
        onPointerLeave={cancelHover}
        onContextMenu={(e) => {
          e.preventDefault()
          cancelHover()
          void call('widget:menu')
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onExpand()
          if (e.key === ' ' && a) void call(running ? 'session:pause' : 'session:resume').then(data.setSnap)
        }}
      >
        <ProgressRing size={ICON} stroke={5} remaining={a ? 1 - progress(a.timer, now) : 1} active={!!a} running={running} color={color}>
          <span
            className="grid place-items-center rounded-full transition-transform duration-150 hover:scale-110"
            style={{
              width: CENTER_HIT * 2 - 4,
              height: CENTER_HIT * 2 - 4,
              background: 'radial-gradient(circle at 35% 30%, rgb(255 255 255 / 0.10), transparent 70%), var(--card-2)',
              boxShadow: 'inset 0 0 0 1px var(--border-strong)',
              color: a ? color : 'var(--text)'
            }}
          >
            <PlayPauseGlyph running={running} size={13} />
          </span>
        </ProgressRing>
      </div>
    </div>
  )
}
