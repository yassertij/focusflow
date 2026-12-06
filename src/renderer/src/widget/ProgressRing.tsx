import { Pause, Play } from 'lucide-react'
import type { ReactNode } from 'react'

/**
 * Circular timer progress: dim track, green arc showing the time left (it
 * shrinks clockwise), a bright head dot, and a glow while a session runs.
 */
export function ProgressRing({
  size,
  stroke,
  remaining,
  active,
  running,
  color,
  children
}: {
  size: number
  stroke: number
  /** 0..1 fraction of the session still to go. */
  remaining: number
  active: boolean
  running: boolean
  color: string
  children?: ReactNode
}) {
  const r = (size - stroke) / 2 - 1
  const c = 2 * Math.PI * r
  const frac = active ? Math.min(1, Math.max(0, remaining)) : 1
  const angle = -Math.PI / 2 + frac * 2 * Math.PI
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="absolute inset-0" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--ring-track)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${c * frac} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{
            transition: 'stroke-dasharray .6s linear, opacity .3s',
            opacity: active ? (running ? 1 : 0.5) : 0.28,
            filter: running ? `drop-shadow(0 0 ${Math.max(1.5, stroke * 0.45)}px color-mix(in srgb, ${color} 70%, transparent))` : undefined
          }}
        />
        {active && frac > 0.01 && frac < 0.999 && (
          <circle cx={size / 2 + r * Math.cos(angle)} cy={size / 2 + r * Math.sin(angle)} r={Math.max(1.6, stroke / 2.6)} fill="#fff" style={{ transition: 'cx .6s linear, cy .6s linear' }} />
        )}
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  )
}

export function PlayPauseGlyph({ running, size = 14 }: { running: boolean; size?: number }) {
  return running ? <Pause className="fill-current" style={{ width: size, height: size }} /> : <Play className="fill-current" style={{ width: size, height: size, marginLeft: size * 0.12 }} />
}
