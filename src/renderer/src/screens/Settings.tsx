import { Bell, Database, Download, FolderOpen, Monitor, Moon, Music2, Palette, Power, ShieldBan, Sun, Timer, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { Settings, SpotifySettings } from '@shared/types'
import { call } from '@/lib/api'
import { useAction, useLoad, useStore } from '@/lib/store'
import { Button, Card, ConfirmDialog, cx, Input, PageHeader, Segmented, Select, Stepper, Switch } from '@/components/ui'

const ACCENTS = ['#1DB954', '#8B5CF6', '#06B6D4', '#F59E0B', '#EC4899', '#F97316']

export function SettingsScreen() {
  const { settings, updateSettings, info, spotify, navigate } = useStore()
  const run = useAction()
  const profiles = useLoad(() => call('profiles:list'), [])
  const sp = useLoad(() => call('spotify:settings'), [])
  const [clearOpen, setClearOpen] = useState(false)
  if (!settings) return null

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => void run(() => updateSettings({ [k]: v } as Partial<Settings>))
  const setSp = async (patch: Partial<SpotifySettings>) => {
    const r = await run(() => call('spotify:updateSettings', patch))
    if (r) sp.reload()
  }

  return (
    <div className="p-8 max-w-[960px] mx-auto space-y-6">
      <PageHeader title="Settings" subtitle="Everything is stored locally on this PC." />

      <Section icon={<Palette className="size-4" />} title="Appearance">
        <Row label="Theme">
          <Segmented
            value={settings.theme}
            onChange={(v) => set('theme', v)}
            options={[
              { value: 'dark', label: <span className="flex items-center gap-1.5"><Moon className="size-3.5" />Dark</span> },
              { value: 'light', label: <span className="flex items-center gap-1.5"><Sun className="size-3.5" />Light</span> },
              { value: 'system', label: <span className="flex items-center gap-1.5"><Monitor className="size-3.5" />System</span> }
            ]}
          />
        </Row>
        <Row label="Accent colour">
          <div className="flex gap-2" role="radiogroup" aria-label="Accent colour">
            {ACCENTS.map((c) => (
              <button key={c} role="radio" aria-checked={settings.accent.toLowerCase() === c.toLowerCase()} aria-label={c} onClick={() => set('accent', c)} className={cx('size-7 rounded-full border-2 transition', settings.accent.toLowerCase() === c.toLowerCase() ? 'border-fg scale-110' : 'border-transparent')} style={{ background: c }} />
            ))}
          </div>
        </Row>
        <Row label="Layout density">
          <Segmented value={settings.density} onChange={(v) => set('density', v)} options={[{ value: 'comfortable', label: 'Comfortable' }, { value: 'compact', label: 'Compact' }]} />
        </Row>
        <Row label="Language" hint="French is planned; the interface is English for now.">
          <Select ariaLabel="Language" className="w-40" value={settings.locale} onChange={(v) => set('locale', v)} options={[{ value: 'en', label: 'English' }, { value: 'fr', label: 'Français (preview)' }]} />
        </Row>
      </Section>

      <Section icon={<Timer className="size-4" />} title="Focus timer">
        <div className="grid grid-cols-2 gap-4 py-2">
          <StepCard label="Focus session" value={settings.defaultFocusMin} min={1} max={240} unit="min" onChange={(v) => set('defaultFocusMin', v)} />
          <StepCard label="Short break" value={settings.shortBreakMin} min={1} max={60} unit="min" onChange={(v) => set('shortBreakMin', v)} />
          <StepCard label="Long break" value={settings.longBreakMin} min={1} max={120} unit="min" onChange={(v) => set('longBreakMin', v)} />
          <StepCard label="Long break after" value={settings.sessionsBeforeLong} min={1} max={12} unit="sessions" onChange={(v) => set('sessionsBeforeLong', v)} />
        </div>
        <Row label="Daily focus goal" hint="Completed focus time per day.">
          <Stepper label="daily goal" value={settings.dailyGoalMin} min={10} max={960} step={10} unit="min" onChange={(v) => set('dailyGoalMin', v)} />
        </Row>
        <Row label="Start breaks automatically">
          <Switch label="Start breaks automatically" checked={settings.autoStartBreaks} onChange={(v) => set('autoStartBreaks', v)} />
        </Row>
        <Row label="Start next focus session after a break">
          <Switch label="Auto start focus" checked={settings.autoStartFocus} onChange={(v) => set('autoStartFocus', v)} />
        </Row>
        <Row label="When Windows goes to sleep" hint="Sleep time is never counted as focus time either way.">
          <Select
            ariaLabel="Sleep behaviour"
            className="w-64"
            value={settings.sleepBehavior}
            onChange={(v) => set('sleepBehavior', v)}
            options={[
              { value: 'pause', label: 'Pause the session' },
              { value: 'continue', label: 'Keep the countdown running' }
            ]}
          />
        </Row>
        <Row label="Timer sounds">
          <div className="flex items-center gap-4">
            <input type="range" aria-label="Sound volume" className="range w-32" min={0} max={1} step={0.05} value={settings.soundVolume} style={{ ['--fill' as string]: `${settings.soundVolume * 100}%` }} onChange={(e) => set('soundVolume', Number(e.target.value))} disabled={!settings.sound} />
            <Button size="sm" variant="ghost" onClick={() => { const a = new Audio(new URL('sounds/alarm.mp3', document.baseURI).href); a.volume = settings.soundVolume; void a.play(); setTimeout(() => a.pause(), 2500) }} disabled={!settings.sound}>
              Test
            </Button>
            <Switch label="Timer sounds" checked={settings.sound} onChange={(v) => set('sound', v)} />
          </div>
        </Row>
      </Section>

      <Section icon={<Bell className="size-4" />} title="Notifications">
        <Row label="Desktop notifications" hint="Native Windows notifications. Profiles can mute categories further.">
          <Switch label="Desktop notifications" checked={settings.desktopNotifications} onChange={(v) => set('desktopNotifications', v)} />
        </Row>
        {(
          [
            ['sessionStart', 'Focus session begins'],
            ['sessionEnd', 'Focus session ends'],
            ['breakStart', 'Break begins'],
            ['breakEnd', 'Break ends'],
            ['deadline', 'Task deadline within an hour'],
            ['blockedApp', 'Blocked app launched (max one per 20 s)']
          ] as const
        ).map(([k, label]) => (
          <Row key={k} label={label} indent>
            <Switch label={label} disabled={!settings.desktopNotifications} checked={settings.notifications[k]} onChange={(v) => set('notifications', { ...settings.notifications, [k]: v })} />
          </Row>
        ))}
      </Section>

      <Section icon={<ShieldBan className="size-4" />} title="Application blocking">
        <Row label="Default profile">
          <Select<string> ariaLabel="Default profile" className="w-64" value={settings.defaultProfileId ? String(settings.defaultProfileId) : ''} onChange={(v) => set('defaultProfileId', v ? Number(v) : null)} options={[{ value: '', label: 'First profile' }, ...(profiles.data ?? []).map((p) => ({ value: String(p.id), label: p.name }))]} />
        </Row>
        <Row label="Emergency override length" hint="Lifts restrictions without ending the session. Shortcut: Ctrl+Alt+Shift+O.">
          <Stepper label="override minutes" value={settings.emergencyOverrideMin} min={1} max={60} unit="min" onChange={(v) => set('emergencyOverrideMin', v)} />
        </Row>
        <Row label="After a crash or restart" hint="Profiles can override this.">
          <Select
            ariaLabel="Recovery policy"
            className="w-64"
            value={settings.recoveryPolicy}
            onChange={(v) => set('recoveryPolicy', v)}
            options={[
              { value: 'pause', label: 'Restore paused (recommended)' },
              { value: 'resume', label: 'Resume automatically' },
              { value: 'end', label: 'End and save' }
            ]}
          />
        </Row>
        <Row label="Allowed and blocked apps, blocking strength">
          <Button size="sm" onClick={() => navigate('blocking')}>
            Open App Blocking
          </Button>
        </Row>
      </Section>

      <Section icon={<Music2 className="size-4" />} title="Spotify">
        <Row label="Account" hint={spotify?.connected ? `Connected as ${spotify.user?.name ?? 'Spotify user'}` : spotify?.configured ? 'Not connected' : 'Needs a Client ID'}>
          <Button size="sm" onClick={() => navigate('spotify')}>
            {spotify?.connected ? 'Manage' : 'Set up'}
          </Button>
        </Row>
        {sp.data && (
          <>
            <Row label="Start music with focus sessions" hint={sp.data.defaultPlaylistName ? `Default: ${sp.data.defaultPlaylistName}` : 'Pick a default playlist on the Spotify page.'}>
              <Switch label="Autoplay" checked={sp.data.autoplay} onChange={(v) => setSp({ autoplay: v })} />
            </Row>
            <Row label="Find missing album covers online" hint="When Spotify doesn't share a cover with Windows, look it up by artist and title on iTunes or Deezer. Only the artist and title are sent.">
              <Switch label="Find missing album covers online" checked={sp.data.onlineCovers} onChange={(v) => setSp({ onlineCovers: v })} />
            </Row>
            <Row label="Pause music during breaks">
              <Switch label="Pause on break" checked={sp.data.pauseOnBreak} onChange={(v) => setSp({ pauseOnBreak: v })} />
            </Row>
            <Row label="Volume when a session starts" hint="Leave off to keep Spotify's current volume.">
              <div className="flex items-center gap-3">
                {sp.data.startVolume !== null && <input type="range" aria-label="Start volume" className="range w-32" min={0} max={100} value={sp.data.startVolume} style={{ ['--fill' as string]: `${sp.data.startVolume}%` }} onChange={(e) => setSp({ startVolume: Number(e.target.value) })} />}
                <Switch label="Set start volume" checked={sp.data.startVolume !== null} onChange={(v) => setSp({ startVolume: v ? 40 : null })} />
              </div>
            </Row>
            <Row label="Redirect port" hint="Must match the Redirect URI in your Spotify app (http://127.0.0.1:PORT/callback).">
              <Input type="number" className="w-28" defaultValue={sp.data.redirectPort} min={1024} max={65535} onBlur={(e) => { const n = Number(e.target.value); if (n !== sp.data!.redirectPort && n >= 1024 && n <= 65535) void setSp({ redirectPort: n }) }} />
            </Row>
          </>
        )}
      </Section>

      <Section icon={<Power className="size-4" />} title="Startup & window">
        <Row label="Launch FocusFlow when Windows starts" hint={info?.version && !window.location.protocol.startsWith('file') ? 'Only applies to the installed app.' : undefined}>
          <Switch label="Launch at startup" checked={settings.launchAtStartup} onChange={(v) => set('launchAtStartup', v)} />
        </Row>
        <Row label="Start minimized to the tray">
          <Switch label="Start minimized" checked={settings.startMinimized} onChange={(v) => set('startMinimized', v)} />
        </Row>
        <Row label="Closing the window keeps FocusFlow in the tray" hint="Exit from the tray menu. Turn off to quit when the window closes.">
          <Switch label="Minimize to tray" checked={settings.minimizeToTray} onChange={(v) => set('minimizeToTray', v)} />
        </Row>
        <Row label="Floating widget on the desktop" hint="A 60 px always-on-top icon: click to open the timer, volume and Spotify; right-click for the menu; drag to move (position is remembered).">
          <div className="flex items-center gap-3">
            <Button size="sm" variant="ghost" onClick={() => run(() => call('mini:toggle'))}>
              Show / hide now
            </Button>
            <Switch label="Floating widget on the desktop" checked={settings.floatingTimer} onChange={(v) => set('floatingTimer', v)} />
          </div>
        </Row>
        <Row label="Widget shortcut" hint="Shows or hides the floating widget from anywhere. Click, then press your key combination; Esc cancels.">
          <ShortcutRecorder value={settings.widgetShortcut} onChange={(v) => set('widgetShortcut', v)} />
        </Row>
        <Row label="Spotify controls in the widget">
          <Switch label="Spotify controls in the widget" checked={settings.widgetShowSpotify} onChange={(v) => set('widgetShowSpotify', v)} />
        </Row>
        <Row label="Reopen the last page">
          <Switch label="Restore last view" checked={settings.restoreLastView} onChange={(v) => set('restoreLastView', v)} />
        </Row>
      </Section>

      <Section icon={<Database className="size-4" />} title="Data">
        <Row label="Database" hint={<span className="select-text break-all">{info?.dbPath}</span>}>
          <Button size="sm" icon={<FolderOpen className="size-3.5" />} onClick={() => call('app:openUserData')}>
            Open folder
          </Button>
        </Row>
        <Row label="Backup now" hint="Backups are also made automatically before upgrades and before clearing data (10 kept).">
          <Button size="sm" onClick={() => run(() => call('data:backup').then((r) => r), 'Backup saved')}>
            Create backup
          </Button>
        </Row>
        <Row label="Export">
          <div className="flex gap-2">
            <Button size="sm" icon={<Download className="size-3.5" />} onClick={() => run(() => call('export:csv', 'tasks'))}>
              Tasks
            </Button>
            <Button size="sm" icon={<Download className="size-3.5" />} onClick={() => run(() => call('export:csv', 'sessions'))}>
              Sessions
            </Button>
            <Button size="sm" icon={<Download className="size-3.5" />} onClick={() => run(() => call('export:csv', 'stats'))}>
              Statistics
            </Button>
          </div>
        </Row>
        <Row label="Clear all application data" hint="Deletes tasks, sessions, profiles and settings, and disconnects Spotify. A backup is saved first.">
          <Button size="sm" variant="danger" icon={<Trash2 className="size-3.5" />} onClick={() => setClearOpen(true)}>
            Clear data…
          </Button>
        </Row>
        <p className="text-[12px] text-faint pt-2">FocusFlow {info?.version} · {info?.platform}</p>
      </Section>

      <ConfirmDialog
        open={clearOpen}
        title="Clear all FocusFlow data?"
        body="This permanently removes your tasks, history, profiles and settings from this PC and restarts FocusFlow. A backup copy is saved in the backups folder first."
        confirmLabel="Clear and restart"
        requireText="DELETE"
        onCancel={() => setClearOpen(false)}
        onConfirm={() => run(() => call('data:clear', { confirmation: 'DELETE' })).then(() => undefined)}
      />
    </div>
  )
}

/** Records an Electron accelerator from a real key press (needs at least one modifier). */
function ShortcutRecorder({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [recording, setRecording] = useState(false)
  const pretty = (accel: string) => accel.replace('CommandOrControl', 'Ctrl').replace(/\+/g, ' + ')
  const keyName = (e: React.KeyboardEvent) => {
    if (/^Key[A-Z]$/.test(e.code)) return e.code.slice(3)
    if (/^Digit\d$/.test(e.code)) return e.code.slice(5)
    if (/^F\d{1,2}$/.test(e.code)) return e.code
    const map: Record<string, string> = { Space: 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', Insert: 'Insert' }
    return map[e.code] ?? null
  }
  return (
    <div className="flex items-center gap-2">
      <button
        onClick={() => setRecording(true)}
        onBlur={() => setRecording(false)}
        onKeyDown={(e) => {
          if (!recording) return
          e.preventDefault()
          if (e.key === 'Escape') return setRecording(false)
          const k = keyName(e)
          const mods = [e.ctrlKey && 'CommandOrControl', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean) as string[]
          if (!k || mods.length === 0) return // wait for a full combination
          onChange([...mods, k].join('+'))
          setRecording(false)
        }}
        className={cx('h-9 min-w-44 px-3 rounded-xl border text-[13px] font-semibold tabular transition', recording ? 'border-accent text-accent bg-accent/10' : 'border-line bg-bg-2 hover:border-line-strong')}
      >
        {recording ? 'Press keys…' : value ? pretty(value) : 'None'}
      </button>
      {value && (
        <Button size="sm" variant="ghost" onClick={() => onChange('')}>
          Clear
        </Button>
      )}
    </div>
  )
}

function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <Card className="p-6">
      <h2 className="flex items-center gap-2 font-semibold mb-2">
        <span className="size-7 rounded-lg bg-card-2 border border-line grid place-items-center text-muted">{icon}</span>
        {title}
      </h2>
      <div className="divide-y divide-line">{children}</div>
    </Card>
  )
}

function Row({ label, hint, children, indent }: { label: string; hint?: ReactNode; children: ReactNode; indent?: boolean }) {
  return (
    <div className={cx('flex items-center justify-between gap-6 py-3.5', indent && 'pl-4')}>
      <div className="min-w-0">
        <p className="text-[13.5px] font-medium">{label}</p>
        {hint && <p className="text-[12px] text-faint mt-0.5">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

function StepCard({ label, value, min, max, unit, onChange }: { label: string; value: number; min: number; max: number; unit: string; onChange: (v: number) => void }) {
  return (
    <div className="surface p-4 flex flex-col items-center gap-3">
      <p className="text-[13px] text-muted font-semibold">{label}</p>
      <Stepper label={label} value={value} min={min} max={max} unit={unit} step={value >= 30 && unit === 'min' ? 5 : 1} onChange={onChange} />
    </div>
  )
}
