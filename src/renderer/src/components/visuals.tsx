import { motion } from 'framer-motion'
import { useId, type ReactNode } from 'react'
import { cx } from './ui'

/**
 * Countdown ring: dim track, glowing gradient arc and a bright head dot —
 * the language of the reference timers, in FocusFlow's palette.
 */
export function TimerRing({
  progress,
  size = 360,
  stroke = 14,
  color = 'var(--accent)',
  colorTo,
  children,
  paused
}: {
  progress: number
  size?: number
  stroke?: number
  color?: string
  colorTo?: string
  children?: ReactNode
  paused?: boolean
}) {
  const id = useId().replace(/:/g, '')
  const r = (size - stroke) / 2 - 8
  const c = 2 * Math.PI * r
  const p = Math.min(1, Math.max(0, progress))
  // The arc shows remaining time, shrinking clockwise from the top.
  const remaining = 1 - p
  const angle = -Math.PI / 2 + remaining * 2 * Math.PI
  const hx = size / 2 + r * Math.cos(angle)
  const hy = size / 2 + r * Math.sin(angle)
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <div className="absolute inset-[12%] rounded-full blur-3xl breathe" style={{ background: `radial-gradient(circle, ${color} 0%, transparent 70%)`, opacity: paused ? 0.25 : 0.5 }} />
      <svg width={size} height={size} className="relative -rotate-0" aria-hidden>
        <defs>
          <linearGradient id={`g-${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={colorTo ?? color} />
            <stop offset="100%" stopColor={color} />
          </linearGradient>
          <filter id={`glow-${id}`} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="6" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {/* tick marks */}
        {Array.from({ length: 60 }, (_, i) => {
          const a = (i / 60) * 2 * Math.PI - Math.PI / 2
          const r1 = r + stroke / 2 + 10
          const r2 = r1 + (i % 5 === 0 ? 7 : 3)
          return (
            <line
              key={i}
              x1={size / 2 + r1 * Math.cos(a)}
              y1={size / 2 + r1 * Math.sin(a)}
              x2={size / 2 + r2 * Math.cos(a)}
              y2={size / 2 + r2 * Math.sin(a)}
              stroke="var(--border-strong)"
              strokeWidth={i % 5 === 0 ? 1.5 : 1}
              strokeLinecap="round"
              opacity={i % 5 === 0 ? 0.9 : 0.45}
            />
          )
        })}
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--ring-track)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#g-${id})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${c * remaining} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          filter={`url(#glow-${id})`}
          style={{ transition: 'stroke-dasharray 0.6s linear', opacity: paused ? 0.55 : 1 }}
        />
        {remaining > 0.002 && (
          <>
            <circle cx={hx} cy={hy} r={stroke / 2 + 3} fill={color} opacity={0.35} />
            <circle cx={hx} cy={hy} r={stroke / 2 - 2} fill="#fff" style={{ transition: 'cx 0.6s linear, cy 0.6s linear' }} />
          </>
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  )
}

/** Session pips under the clock (filled = completed in this cycle). */
export function SessionDots({ total, done, current, color = 'var(--accent)' }: { total: number; done: number; current?: boolean; color?: string }) {
  return (
    <div className="flex items-center gap-1.5" aria-label={`${done} of ${total} sessions before a long break`}>
      {Array.from({ length: total }, (_, i) => {
        const filled = i < done
        const live = current && i === done
        return (
          <motion.span
            key={i}
            className="h-2.5 rounded-full"
            animate={{ width: live ? 18 : 6, opacity: filled || live ? 1 : 0.35 }}
            style={{ background: filled || live ? color : 'var(--muted)' }}
          />
        )
      })}
    </div>
  )
}

export function Logo({ size = 34 }: { size?: number }) {
  return (
    <div className="bezel grid place-items-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" aria-hidden>
        <defs>
          <radialGradient id="logo-g" cx="35%" cy="30%" r="80%">
            <stop offset="0%" stopColor="#6ee7a0" />
            <stop offset="55%" stopColor="var(--accent)" />
            <stop offset="100%" stopColor="#0d5c2c" />
          </radialGradient>
        </defs>
        <circle cx="12" cy="12" r="11" fill="url(#logo-g)" />
        <path d="M12 4.5a7.5 7.5 0 1 1-7.5 7.5" fill="none" stroke="#06140c" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="12" cy="12" r="2.6" fill="#06140c" />
      </svg>
    </div>
  )
}

export type GenreKey = 'deep' | 'lofi' | 'ambient' | 'classical' | 'instrumental' | 'coding'

export const GENRES: { key: GenreKey; label: string; query: string; hint: string }[] = [
  { key: 'deep', label: 'Deep Focus', query: 'deep focus', hint: 'Minimal, steady, wordless' },
  { key: 'lofi', label: 'Lo-Fi', query: 'lofi beats study', hint: 'Warm beats, soft texture' },
  { key: 'ambient', label: 'Ambient', query: 'ambient focus', hint: 'Spacious drones and pads' },
  { key: 'classical', label: 'Classical', query: 'classical focus', hint: 'Piano and strings' },
  { key: 'instrumental', label: 'Instrumental', query: 'instrumental study', hint: 'Melody without lyrics' },
  { key: 'coding', label: 'Coding Music', query: 'coding music', hint: 'Electronic flow states' }
]

/** Embossed glowing disc in a squircle bezel — each genre gets its own engraving. */
export function GenreDisc({ genre, size = 96, dim }: { genre: GenreKey; size?: number; dim?: boolean }) {
  const id = useId().replace(/:/g, '')
  const engraving: Record<GenreKey, ReactNode> = {
    deep: (
      <g fill="none" stroke="#062a14" strokeLinecap="round">
        <circle cx="50" cy="50" r="10" strokeWidth="5" />
        <circle cx="50" cy="50" r="21" strokeWidth="4" opacity=".8" />
        <circle cx="50" cy="50" r="31" strokeWidth="3" opacity=".55" />
      </g>
    ),
    lofi: (
      <g fill="none" stroke="#062a14">
        {[12, 18, 24, 30, 35].map((r) => (
          <circle key={r} cx="50" cy="50" r={r} strokeWidth="1.6" opacity=".7" />
        ))}
        <circle cx="50" cy="50" r="6" fill="#062a14" />
        <path d="M70 26 L58 46" strokeWidth="4" strokeLinecap="round" />
      </g>
    ),
    ambient: (
      <g fill="none" stroke="#062a14" strokeLinecap="round" strokeWidth="5">
        <path d="M24 44c8-8 18-8 26 0s18 8 26 0" opacity=".9" />
        <path d="M24 58c8-8 18-8 26 0s18 8 26 0" opacity=".55" />
      </g>
    ),
    classical: (
      <g fill="#062a14">
        <rect x="30" y="34" width="6" height="32" rx="3" />
        <rect x="42" y="28" width="6" height="44" rx="3" />
        <rect x="54" y="38" width="6" height="24" rx="3" />
        <rect x="66" y="31" width="6" height="38" rx="3" opacity=".8" />
      </g>
    ),
    instrumental: (
      <g fill="none" stroke="#062a14" strokeWidth="5" strokeLinecap="round">
        <path d="M27 40 Q 50 30 73 40" />
        <path d="M30 52 Q 50 44 70 52" opacity=".75" />
        <path d="M34 64 Q 50 58 66 64" opacity=".5" />
      </g>
    ),
    coding: (
      <g fill="none" stroke="#062a14" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M38 36 L26 50 L38 64" />
        <path d="M62 36 L74 50 L62 64" />
        <path d="M54 32 L46 68" strokeWidth="5" opacity=".8" />
      </g>
    )
  }
  return (
    <div className="bezel grid place-items-center transition-transform duration-300 group-hover:scale-[1.04]" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" width={size * 0.78} height={size * 0.78} aria-hidden style={{ filter: dim ? 'saturate(0.3) brightness(0.7)' : undefined }}>
        <defs>
          <radialGradient id={`d-${id}`} cx="38%" cy="32%" r="75%">
            <stop offset="0%" stopColor="#7ef0a8" />
            <stop offset="45%" stopColor="#1ed760" />
            <stop offset="100%" stopColor="#0b6b30" />
          </radialGradient>
          <filter id={`n-${id}`}>
            <feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="2" seed="4" />
            <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .22 0" />
            <feComposite in2="SourceGraphic" operator="in" />
          </filter>
        </defs>
        <circle cx="50" cy="52" r="44" fill="#000" opacity=".5" />
        <circle cx="50" cy="50" r="44" fill={`url(#d-${id})`} />
        <circle cx="50" cy="50" r="44" fill="#fff" filter={`url(#n-${id})`} />
        <circle cx="50" cy="50" r="43" fill="none" stroke="#b9ffd2" strokeOpacity=".35" strokeWidth="1" />
        {engraving[genre]}
      </svg>
    </div>
  )
}

export function Equalizer({ playing, className }: { playing: boolean; className?: string }) {
  return (
    <span className={cx('eq inline-flex items-end gap-[2px] h-3', className)} aria-hidden>
      {[0, 1, 2].map((i) => (
        <span key={i} className="w-[3px] h-full rounded-sm bg-accent" style={{ animationPlayState: playing ? 'running' : 'paused' }} />
      ))}
    </span>
  )
}

export function StatTile({ label, value, sub, icon, tone = 'neutral' }: { label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode; tone?: 'neutral' | 'accent' | 'purple' | 'warn' }) {
  const toneCls = { neutral: 'text-muted bg-card-2', accent: 'text-accent bg-accent/12', purple: 'text-accent-2 bg-accent-2/12', warn: 'text-warn bg-warn/12' }
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between">
        <p className="text-[12px] font-semibold text-muted">{label}</p>
        {icon && <div className={cx('size-8 rounded-xl grid place-items-center', toneCls[tone])}>{icon}</div>}
      </div>
      <div className="font-display text-[28px] font-semibold mt-2 tabular leading-none">{value}</div>
      {sub && <div className="text-[12px] text-faint mt-2">{sub}</div>}
    </div>
  )
}
