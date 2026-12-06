import { AnimatePresence, motion } from 'framer-motion'
import { clsx } from 'clsx'
import { AlertTriangle, CheckCircle2, Info, Loader2, Minus, Plus, X, XCircle } from 'lucide-react'
import { forwardRef, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react'
import { useStore } from '@/lib/store'

export const cx = clsx

// ── Buttons ───────────────────────────────────────────────────────────────

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent-soft'
const variants: Record<Variant, string> = {
  primary: 'bg-accent text-black hover:brightness-110 shadow-[0_8px_24px_-8px_var(--accent)]',
  secondary: 'bg-card-2 text-fg border border-line hover:bg-card-hover',
  ghost: 'text-muted hover:text-fg hover:bg-card-2',
  danger: 'bg-danger/90 text-white hover:bg-danger',
  'accent-soft': 'bg-accent/15 text-accent hover:bg-accent/25'
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: 'sm' | 'md' | 'lg' | 'xl'
  loading?: boolean
  icon?: ReactNode
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading, icon, className, children, disabled, ...rest },
  ref
) {
  const sizes = { sm: 'h-8 px-3 text-[13px] gap-1.5 rounded-xl', md: 'h-10 px-4 gap-2 rounded-2xl', lg: 'h-12 px-6 gap-2 rounded-2xl text-[15px]', xl: 'h-14 px-8 gap-3 rounded-full text-[15px] tracking-wide' }
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cx(
        'inline-flex items-center justify-center font-semibold whitespace-nowrap transition-all duration-150 select-none active:scale-[0.98] disabled:opacity-45 disabled:pointer-events-none',
        sizes[size],
        variants[variant],
        className
      )}
      {...rest}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  )
})

export function IconButton({ label, className, size = 'md', active, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; size?: 'sm' | 'md' | 'lg'; active?: boolean }) {
  const sizes = { sm: 'size-8', md: 'size-10', lg: 'size-14' }
  return (
    <button
      aria-label={label}
      title={label}
      className={cx(
        'inline-flex items-center justify-center rounded-full border transition-all duration-150 active:scale-95 disabled:opacity-40 disabled:pointer-events-none',
        active ? 'border-accent/50 bg-accent/15 text-accent' : 'border-line text-muted hover:text-fg hover:border-line-strong hover:bg-card-2',
        sizes[size],
        className
      )}
      {...rest}
    />
  )
}

// ── Layout primitives ─────────────────────────────────────────────────────

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx('card', className)} {...rest}>
      {children}
    </div>
  )
}

export function SectionTitle({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cx('flex items-center justify-between mb-3', className)}>
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{children}</h3>
      {action}
    </div>
  )
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-6 mb-6">
      <div>
        <h1 className="font-display text-[28px] font-semibold tracking-tight leading-tight">{title}</h1>
        {subtitle && <p className="text-muted mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  )
}

export function Badge({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'accent' | 'purple' | 'warn' | 'danger'; className?: string }) {
  const tones = {
    neutral: 'bg-card-2 text-muted border-line',
    accent: 'bg-accent/12 text-accent border-accent/25',
    purple: 'bg-accent-2/12 text-accent-2 border-accent-2/25',
    warn: 'bg-warn/12 text-warn border-warn/25',
    danger: 'bg-danger/12 text-danger border-danger/25'
  }
  return <span className={cx('inline-flex items-center gap-1 h-6 px-2 rounded-full border text-[11px] font-semibold', tones[tone], className)}>{children}</span>
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx('animate-spin text-muted', className ?? 'size-5')} />
}

export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-14 px-6">
      <div className="size-14 rounded-2xl bg-card-2 border border-line grid place-items-center text-muted mb-4">{icon}</div>
      <p className="font-semibold">{title}</p>
      {body && <p className="text-muted text-[13px] mt-1 max-w-sm">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('animate-pulse rounded-xl bg-card-2', className)} />
}

// ── Form controls ─────────────────────────────────────────────────────────

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="block text-[12px] font-semibold text-muted mb-1.5">{label}</span>
      {children}
      {hint && <span className="block text-[12px] text-faint mt-1.5">{hint}</span>}
    </label>
  )
}

const inputBase = 'w-full h-10 px-3 rounded-xl bg-bg-2 border border-line text-fg placeholder:text-faint outline-none focus:border-accent/60 focus:ring-2 focus:ring-accent/20 transition'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cx(inputBase, className)} {...rest} />
})

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx(inputBase, 'h-auto py-2 min-h-24 resize-y', className)} {...rest} />
}

export function Select<T extends string>({ value, onChange, options, className, ariaLabel }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; className?: string; ariaLabel?: string }) {
  return (
    <select aria-label={ariaLabel} value={value} onChange={(e) => onChange(e.target.value as T)} className={cx(inputBase, 'pr-8 appearance-none bg-[length:16px] bg-no-repeat bg-[right_10px_center]', className)} style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23a1a1aa' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E")` }}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx('relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 disabled:opacity-40', checked ? 'bg-accent' : 'bg-line-strong')}
    >
      <span className={cx('absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform duration-200', checked && 'translate-x-5')} />
    </button>
  )
}

export function Segmented<T extends string | number>({ value, onChange, options, className, size = 'md' }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; className?: string; size?: 'sm' | 'md' }) {
  const id = useId()
  return (
    <div role="radiogroup" className={cx('inline-flex p-1 rounded-full bg-bg-2 border border-line', className)}>
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={String(o.value)}
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cx('relative rounded-full font-semibold transition-colors', size === 'sm' ? 'h-7 px-3 text-[12px]' : 'h-8 px-4 text-[13px]', active ? 'text-fg' : 'text-muted hover:text-fg')}
          >
            {active && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-full bg-card-hover border border-line-strong" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
            <span className="relative">{o.label}</span>
          </button>
        )
      })}
    </div>
  )
}

/** Big −/value/+ stepper (from the settings reference). */
export function Stepper({ value, onChange, min, max, step = 1, unit, label }: { value: number; onChange: (v: number) => void; min: number; max: number; step?: number; unit?: string; label: string }) {
  const clamp = (v: number) => Math.min(max, Math.max(min, v))
  return (
    <div className="flex items-center gap-4" aria-label={label}>
      <IconButton label={`Decrease ${label}`} size="md" className="rounded-xl" disabled={value <= min} onClick={() => onChange(clamp(value - step))}>
        <Minus className="size-4" />
      </IconButton>
      <div className="min-w-20 text-center">
        <div className="font-display text-[32px] font-semibold leading-none tabular">{String(value).padStart(2, '0')}</div>
        {unit && <div className="text-muted text-[12px] mt-1">{unit}</div>}
      </div>
      <IconButton label={`Increase ${label}`} size="md" className="rounded-xl" disabled={value >= max} onClick={() => onChange(clamp(value + step))}>
        <Plus className="size-4" />
      </IconButton>
    </div>
  )
}

export function Chip({ active, children, onClick, className }: { active?: boolean; children: ReactNode; onClick?: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        'h-10 px-4 rounded-2xl text-[13px] font-semibold border transition-all active:scale-[0.97]',
        active ? 'bg-accent/15 text-accent border-accent/40' : 'bg-card-2 text-muted border-line hover:text-fg hover:border-line-strong',
        className
      )}
    >
      {children}
    </button>
  )
}

// ── Dialogs ───────────────────────────────────────────────────────────────

export function Dialog({ open, onClose, title, children, width = 'max-w-lg', footer, dismissable = true }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; width?: string; footer?: ReactNode; dismissable?: boolean }) {
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissable) onClose()
      if (e.key === 'Tab' && panel.current) {
        const f = panel.current.querySelectorAll<HTMLElement>('button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex="-1"])')
        if (!f.length) return
        const first = f[0]!
        const last = f[f.length - 1]!
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    setTimeout(() => panel.current?.querySelector<HTMLElement>('[data-autofocus],input,button')?.focus(), 30)
    return () => {
      window.removeEventListener('keydown', onKey)
      prev?.focus?.()
    }
  }, [open, onClose, dismissable])

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 grid place-items-center p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={dismissable ? onClose : undefined} />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            className={cx('relative w-full card p-0 overflow-hidden max-h-[88vh] flex flex-col', width)}
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
          >
            {title !== undefined && (
              <div className="flex items-center justify-between px-6 pt-5 pb-1">
                <h2 className="font-display text-[19px] font-semibold">{title}</h2>
                {dismissable && (
                  <IconButton label="Close" size="sm" onClick={onClose}>
                    <X className="size-4" />
                  </IconButton>
                )}
              </div>
            )}
            <div className="px-6 py-4 overflow-y-auto">{children}</div>
            {footer && <div className="px-6 py-4 border-t border-line flex justify-end gap-2 bg-bg-2/40">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  tone = 'danger',
  onConfirm,
  onCancel,
  requireText
}: {
  open: boolean
  title: string
  body: ReactNode
  confirmLabel: string
  tone?: 'danger' | 'primary'
  onConfirm: () => void | Promise<void>
  onCancel: () => void
  requireText?: string
}) {
  const [busy, setBusy] = useState(false)
  const [typed, setTyped] = useState('')
  useEffect(() => {
    if (open) setTyped('')
  }, [open])
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title={title}
      width="max-w-md"
      footer={
        <>
          <Button variant="ghost" onClick={onCancel} data-autofocus>
            Cancel
          </Button>
          <Button
            variant={tone}
            loading={busy}
            disabled={requireText !== undefined && typed !== requireText}
            onClick={async () => {
              setBusy(true)
              try {
                await onConfirm()
              } finally {
                setBusy(false)
              }
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="text-muted leading-relaxed">{body}</div>
      {requireText && (
        <Field label={`Type ${requireText} to confirm`} className="mt-4">
          <Input value={typed} onChange={(e) => setTyped(e.target.value)} />
        </Field>
      )}
    </Dialog>
  )
}

// ── Toasts ────────────────────────────────────────────────────────────────

export function Toasts() {
  const { toasts, dismissToast } = useStore()
  const icons = {
    info: <Info className="size-4 text-accent-2" />,
    success: <CheckCircle2 className="size-4 text-accent" />,
    warning: <AlertTriangle className="size-4 text-warn" />,
    error: <XCircle className="size-4 text-danger" />
  }
  return (
    <div className="fixed bottom-24 right-5 z-[60] flex flex-col gap-2 w-[340px]" aria-live="polite">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 30 }}
            className="card px-4 py-3 flex gap-3 items-start backdrop-blur-xl"
            style={{ background: 'var(--glass)' }}
          >
            <div className="mt-0.5">{icons[t.kind]}</div>
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-[13px]">{t.title}</p>
              {t.message && <p className="text-muted text-[12px] mt-0.5 break-words">{t.message}</p>}
            </div>
            <button aria-label="Dismiss" onClick={() => dismissToast(t.id)} className="text-faint hover:text-fg">
              <X className="size-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

export function Callout({ tone = 'info', title, children, action }: { tone?: 'info' | 'warn' | 'danger' | 'accent'; title: string; children?: ReactNode; action?: ReactNode }) {
  const tones = {
    info: 'border-accent-2/30 bg-accent-2/8',
    warn: 'border-warn/30 bg-warn/8',
    danger: 'border-danger/30 bg-danger/8',
    accent: 'border-accent/30 bg-accent/8'
  }
  const icon = { info: <Info className="size-4 text-accent-2" />, warn: <AlertTriangle className="size-4 text-warn" />, danger: <XCircle className="size-4 text-danger" />, accent: <CheckCircle2 className="size-4 text-accent" /> }
  return (
    <div className={cx('rounded-2xl border px-4 py-3 flex gap-3 items-start', tones[tone])}>
      <div className="mt-0.5 shrink-0">{icon[tone]}</div>
      <div className="flex-1 text-[13px]">
        <p className="font-semibold">{title}</p>
        {children && <div className="text-muted mt-0.5 leading-relaxed">{children}</div>}
      </div>
      {action}
    </div>
  )
}
