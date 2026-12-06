import { motion } from 'framer-motion'
import { BarChart3, CheckSquare, History, LayoutDashboard, Music2, Settings as SettingsIcon, ShieldBan, Timer } from 'lucide-react'
import { t, type MessageKey } from '@shared/i18n'
import { formatClock, PHASE_LABEL, remainingMs } from '@shared/timer'
import { useNow, useStore, type View } from '@/lib/store'
import { cx } from './ui'
import { Logo } from './visuals'

const NAV: { view: View; key: MessageKey; icon: typeof Timer; shortcut: string }[] = [
  { view: 'dashboard', key: 'nav.dashboard', icon: LayoutDashboard, shortcut: '1' },
  { view: 'focus', key: 'nav.focus', icon: Timer, shortcut: '2' },
  { view: 'tasks', key: 'nav.tasks', icon: CheckSquare, shortcut: '3' },
  { view: 'spotify', key: 'nav.spotify', icon: Music2, shortcut: '4' },
  { view: 'blocking', key: 'nav.blocking', icon: ShieldBan, shortcut: '5' },
  { view: 'stats', key: 'nav.stats', icon: BarChart3, shortcut: '6' },
  { view: 'history', key: 'nav.history', icon: History, shortcut: '7' },
  { view: 'settings', key: 'nav.settings', icon: SettingsIcon, shortcut: '8' }
]

export function Sidebar() {
  const { view, navigate, snapshot, spotify } = useStore()
  const active = snapshot?.active
  const now = useNow(active?.timer.status === 'running', 1000)
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <aside className="w-[240px] shrink-0 flex flex-col border-r border-line bg-bg-2/60">
      <div className="h-11 drag" />
      <div className="px-5 pb-5 flex items-center gap-3">
        <Logo />
        <div>
          <p className="font-display font-bold text-[17px] leading-none tracking-tight">FocusFlow</p>
          <p className="text-[11px] text-faint mt-1">{today}</p>
        </div>
      </div>

      <nav className="px-3 flex-1 space-y-0.5" aria-label="Main">
        {NAV.map(({ view: v, key, icon: Icon, shortcut }) => {
          const on = view === v
          return (
            <button
              key={v}
              onClick={() => navigate(v)}
              aria-current={on ? 'page' : undefined}
              title={`${t(key)} (Ctrl+${shortcut})`}
              className={cx('relative w-full h-10 px-3 rounded-xl flex items-center gap-3 text-[13.5px] font-semibold transition-colors', on ? 'text-fg' : 'text-muted hover:text-fg hover:bg-card-2/60')}
            >
              {on && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-xl bg-card border border-line" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
              <Icon className={cx('relative size-[18px]', on && (v === 'spotify' ? 'text-accent' : 'text-fg'))} />
              <span className="relative flex-1 text-left">{t(key)}</span>
              {v === 'focus' && active && (
                <span className={cx('relative text-[11px] tabular font-bold', active.timer.phase === 'focus' ? 'text-accent' : 'text-accent-2')}>{formatClock(remainingMs(active.timer, now))}</span>
              )}
              {v === 'spotify' && spotify?.connected && <span className="relative size-1.5 rounded-full bg-accent" />}
            </button>
          )
        })}
      </nav>

      {active && (
        <button onClick={() => navigate('focus')} className="mx-3 mb-3 p-3 rounded-2xl border border-line bg-card text-left hover:border-line-strong transition">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted">{PHASE_LABEL[active.timer.phase]}{active.timer.status === 'paused' ? ' · Paused' : ''}</p>
          <p className="font-display text-[22px] font-semibold tabular leading-tight">{formatClock(remainingMs(active.timer, now))}</p>
          {active.taskTitle && <p className="text-[12px] text-muted truncate">{active.taskTitle}</p>}
        </button>
      )}
    </aside>
  )
}
