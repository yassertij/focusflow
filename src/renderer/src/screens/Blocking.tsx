import { motion } from 'framer-motion'
import { AppWindow, Check, Copy, ExternalLink, FileSearch, FlaskConical, Plus, Radar, Save, Search, ShieldAlert, ShieldBan, ShieldCheck, ShieldOff, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { MODE_INFO } from '@shared/blocking-rules'
import type { AppCategory, AppEntry, BlockingMode, DiscoveredApp, FocusProfile, RecoveryPolicy } from '@shared/types'
import { call } from '@/lib/api'
import { useAction, useLoad, useStore } from '@/lib/store'
import { PROFILE_ICONS } from '@/components/SessionDialogs'
import { Badge, Button, Callout, Card, ConfirmDialog, cx, Dialog, EmptyState, Field, IconButton, Input, PageHeader, Segmented, Select, Skeleton, Spinner, Switch, Textarea } from '@/components/ui'

const CATEGORIES: { value: AppCategory; label: string }[] = [
  { value: 'game', label: 'Game' },
  { value: 'social', label: 'Social media' },
  { value: 'communication', label: 'Communication' },
  { value: 'browser', label: 'Browser' },
  { value: 'entertainment', label: 'Entertainment' },
  { value: 'development', label: 'Development' },
  { value: 'productivity', label: 'Productivity' },
  { value: 'music', label: 'Music' },
  { value: 'other', label: 'Other' }
]
const CATEGORY_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.value, c.label])) as Record<AppCategory, string>

export function BlockingScreen() {
  const [tab, setTab] = useState<'profiles' | 'apps' | 'log'>('profiles')
  const { blocker } = useStore()
  return (
    <div className="p-8 max-w-[1400px] mx-auto">
      <PageHeader
        title="App Blocking"
        subtitle="Choose what may run during focus sessions. Restrictions only exist while a focus session is running."
        actions={<Segmented value={tab} onChange={setTab} options={[{ value: 'profiles', label: 'Profiles' }, { value: 'apps', label: 'Applications' }, { value: 'log', label: 'Activity' }]} />}
      />
      {blocker && !blocker.available && (
        <div className="mb-5">
          <Callout tone="warn" title="Process monitoring unavailable">
            FocusFlow could not start its process scanner (PowerShell/CIM or tasklist). Sessions still work, but apps cannot be blocked. See README → Troubleshooting.
          </Callout>
        </div>
      )}
      {tab === 'profiles' && <ProfilesTab />}
      {tab === 'apps' && <AppsTab />}
      {tab === 'log' && <ActivityTab />}
    </div>
  )
}

// ── Profiles ──────────────────────────────────────────────────────────────

function ProfilesTab() {
  const run = useAction()
  const { settings, updateSettings, dataVersion } = useStore()
  const [v, setV] = useState(0)
  const profiles = useLoad(() => call('profiles:list'), [v, dataVersion])
  const apps = useLoad(() => call('apps:list'), [v])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const selected = profiles.data?.find((p) => p.id === selectedId) ?? profiles.data?.[0] ?? null

  useEffect(() => {
    if (!selectedId && profiles.data?.[0]) setSelectedId(profiles.data[0].id)
  }, [profiles.data, selectedId])

  const create = async () => {
    const base = selected ?? profiles.data?.[0]
    if (!base) return
    const p = await run(() =>
      call('profiles:save', { ...base, id: undefined, name: 'New profile', description: 'Custom rules', icon: 'target', allowedAppIds: [], blockedAppIds: [], playlistUri: null, playlistName: null })
    )
    if (p) {
      setV((x) => x + 1)
      setSelectedId(p.id)
    }
  }

  return (
    <div className="grid grid-cols-[300px_1fr] gap-6 max-[1100px]:grid-cols-1">
      <div className="space-y-2">
        {profiles.data?.map((p) => {
          const Icon = PROFILE_ICONS[p.icon] ?? ShieldBan
          const on = p.id === selected?.id
          return (
            <button key={p.id} onClick={() => setSelectedId(p.id)} className={cx('w-full card p-3.5 flex items-center gap-3 text-left transition', on ? 'border-accent/50' : 'hover:border-line-strong')}>
              <div className={cx('size-10 rounded-xl grid place-items-center', on ? 'bg-accent text-black' : 'bg-card-2 text-muted')}>
                <Icon className="size-5" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold truncate flex items-center gap-2">
                  {p.name}
                  {settings?.defaultProfileId === p.id && <Badge tone="accent">Default</Badge>}
                </p>
                <p className="text-[12px] text-muted">
                  {MODE_INFO[p.blockingMode].label} · {p.blockedAppIds.length} blocked
                </p>
              </div>
            </button>
          )
        }) ?? <Skeleton className="h-40" />}
        <Button variant="ghost" className="w-full" icon={<Plus className="size-4" />} onClick={create}>
          New profile
        </Button>
      </div>
      {selected && apps.data ? (
        <ProfileEditor
          key={selected.id}
          profile={selected}
          apps={apps.data}
          isDefault={settings?.defaultProfileId === selected.id}
          onMakeDefault={() => updateSettings({ defaultProfileId: selected.id })}
          onSaved={() => setV((x) => x + 1)}
          onDuplicated={(id) => {
            setV((x) => x + 1)
            setSelectedId(id)
          }}
          onDeleted={() => {
            setSelectedId(null)
            setV((x) => x + 1)
          }}
        />
      ) : (
        <Skeleton className="h-[600px]" />
      )}
    </div>
  )
}

type Perm = 'allow' | 'block' | 'none'

function ProfileEditor({ profile, apps, isDefault, onMakeDefault, onSaved, onDuplicated, onDeleted }: { profile: FocusProfile; apps: AppEntry[]; isDefault: boolean; onMakeDefault: () => void; onSaved: () => void; onDuplicated: (id: number) => void; onDeleted: () => void }) {
  const run = useAction()
  const { spotify, toast } = useStore()
  const [draft, setDraft] = useState<FocusProfile>(profile)
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [testing, setTesting] = useState(false)
  const [appFilter, setAppFilter] = useState('')
  const playlists = useLoad(() => (spotify?.connected ? call('spotify:playlists') : Promise.resolve([])), [spotify?.connected])
  const dirty = JSON.stringify(draft) !== JSON.stringify(profile)
  const set = <K extends keyof FocusProfile>(k: K, v: FocusProfile[K]) => setDraft((d) => ({ ...d, [k]: v }))

  const perm = (id: number): Perm => (draft.blockedAppIds.includes(id) ? 'block' : draft.allowedAppIds.includes(id) ? 'allow' : 'none')
  const setPerm = (id: number, p: Perm) =>
    setDraft((d) => ({
      ...d,
      blockedAppIds: p === 'block' ? [...new Set([...d.blockedAppIds, id])] : d.blockedAppIds.filter((x) => x !== id),
      allowedAppIds: p === 'allow' ? [...new Set([...d.allowedAppIds, id])] : d.allowedAppIds.filter((x) => x !== id)
    }))

  const save = async () => {
    setSaving(true)
    const r = await run(() => call('profiles:save', draft), 'Profile saved')
    setSaving(false)
    if (r) onSaved()
  }

  const test = async () => {
    setTesting(true)
    if (dirty) await call('profiles:save', draft).catch(() => undefined)
    const r = await run(() => call('blocker:test', profile.id))
    setTesting(false)
    if (r)
      toast({
        kind: r.matched ? 'warning' : 'success',
        title: r.matched ? `${r.names.length} running app(s) would be blocked` : 'Nothing running would be blocked',
        message: r.matched ? r.names.join(', ') : 'Dry run only — nothing was closed.'
      })
  }

  const visibleApps = apps.filter((a) => !appFilter || `${a.name} ${a.exeName}`.toLowerCase().includes(appFilter.toLowerCase()))

  return (
    <Card className="p-6 space-y-7">
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 grid grid-cols-[1fr_200px] gap-3">
          <Field label="Profile name">
            <Input value={draft.name} onChange={(e) => set('name', e.target.value)} maxLength={60} />
          </Field>
          <Field label="Icon">
            <Select ariaLabel="Icon" value={draft.icon} onChange={(v) => set('icon', v)} options={Object.keys(PROFILE_ICONS).map((k) => ({ value: k, label: k[0]!.toUpperCase() + k.slice(1) }))} />
          </Field>
          <Field label="Description" className="col-span-2">
            <Textarea rows={2} className="min-h-0" value={draft.description} onChange={(e) => set('description', e.target.value)} maxLength={300} />
          </Field>
        </div>
      </div>

      <section>
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted mb-3">Timing</p>
        <div className="grid grid-cols-4 gap-3">
          <NumberField label="Focus (min)" value={draft.focusMin} min={1} max={240} onChange={(v) => set('focusMin', v)} />
          <NumberField label="Short break" value={draft.shortBreakMin} min={1} max={60} onChange={(v) => set('shortBreakMin', v)} />
          <NumberField label="Long break" value={draft.longBreakMin} min={1} max={120} onChange={(v) => set('longBreakMin', v)} />
          <NumberField label="Long break after" value={draft.sessionsBeforeLong} min={1} max={12} onChange={(v) => set('sessionsBeforeLong', v)} />
        </div>
      </section>

      <section>
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted mb-3">Blocking strength</p>
        <div className="grid grid-cols-4 gap-3 max-[1300px]:grid-cols-2">
          {(['off', 'warn', 'soft', 'strict'] as BlockingMode[]).map((m) => {
            const Icon = { off: ShieldOff, warn: ShieldAlert, soft: ShieldCheck, strict: ShieldBan }[m]
            const on = draft.blockingMode === m
            return (
              <button key={m} onClick={() => set('blockingMode', m)} className={cx('text-left p-4 rounded-2xl border transition', on ? 'border-accent/60 bg-accent/10' : 'border-line bg-card-2 hover:border-line-strong')}>
                <Icon className={cx('size-5 mb-2', on ? 'text-accent' : 'text-muted')} />
                <p className="font-semibold text-[13px]">{MODE_INFO[m].label}</p>
                <p className="text-[11.5px] text-muted mt-1 leading-snug">{MODE_INFO[m].detail}</p>
              </button>
            )
          })}
        </div>
        <p className="text-[12px] text-faint mt-3">
          FocusFlow never touches Windows system processes, security software, Task Manager or itself. Pausing or ending a session, the emergency override and <b>Ctrl+Alt+Shift+O</b> always restore access.
        </p>
      </section>

      <section>
        <div className="flex items-center justify-between mb-3">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Application permissions</p>
          <div className="flex gap-2 items-center">
            <div className="relative w-56">
              <Search className="size-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <Input className="h-8 pl-8 text-[12px]" placeholder="Filter apps" value={appFilter} onChange={(e) => setAppFilter(e.target.value)} />
            </div>
          </div>
        </div>
        {apps.length === 0 ? (
          <EmptyState icon={<AppWindow className="size-6" />} title="No applications managed yet" body="Open the Applications tab to scan installed apps or add an .exe. Then decide here what this profile allows or blocks." />
        ) : (
          <div className="surface divide-y divide-line max-h-[380px] overflow-y-auto">
            {visibleApps.map((a) => (
              <div key={a.id} className="flex items-center gap-3 px-3 py-2">
                <AppIcon path={a.exePath} />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-[13px] truncate">{a.name}</p>
                  <p className="text-[11px] text-faint truncate">{CATEGORY_LABEL[a.category]} · {a.exeName}</p>
                </div>
                <Segmented<Perm>
                  size="sm"
                  value={perm(a.id)}
                  onChange={(p) => setPerm(a.id, p)}
                  options={[
                    { value: 'allow', label: <span className={perm(a.id) === 'allow' ? 'text-accent' : ''}>Allow</span> },
                    { value: 'none', label: 'Default' },
                    { value: 'block', label: <span className={perm(a.id) === 'block' ? 'text-danger' : ''}>Block</span> }
                  ]}
                />
              </div>
            ))}
          </div>
        )}
        <div className="flex items-center justify-between surface px-4 py-3 mt-3">
          <div>
            <p className="font-semibold text-[13px]">Always allow Spotify</p>
            <p className="text-[12px] text-muted">Keeps your music app running even if it is on a block list.</p>
          </div>
          <Switch label="Always allow Spotify" checked={draft.allowSpotify} onChange={(v) => set('allowSpotify', v)} />
        </div>
      </section>

      <section className="grid grid-cols-2 gap-6 max-[1100px]:grid-cols-1">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted mb-3">Music</p>
          {spotify?.connected ? (
            <Select<string>
              ariaLabel="Profile playlist"
              value={draft.playlistUri ?? ''}
              onChange={(uri) => {
                const p = playlists.data?.find((x) => x.uri === uri)
                setDraft((d) => ({ ...d, playlistUri: uri || null, playlistName: p?.name ?? null }))
              }}
              options={[{ value: '', label: 'Use default playlist' }, ...(draft.playlistUri && !playlists.data?.some((p) => p.uri === draft.playlistUri) ? [{ value: draft.playlistUri, label: draft.playlistName ?? draft.playlistUri }] : []), ...(playlists.data ?? []).map((p) => ({ value: p.uri, label: p.name }))]}
            />
          ) : (
            <p className="text-[13px] text-muted">Connect Spotify to pick a playlist for this profile.</p>
          )}
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted mb-3 mt-6">After a crash or restart</p>
          <Select<RecoveryPolicy>
            ariaLabel="Recovery behaviour"
            value={draft.recoveryPolicy}
            onChange={(v) => set('recoveryPolicy', v)}
            options={[
              { value: 'pause', label: 'Restore the session paused (recommended)' },
              { value: 'resume', label: 'Resume automatically' },
              { value: 'end', label: 'End and save the session' }
            ]}
          />
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted mb-3">Notifications</p>
          <div className="surface divide-y divide-line">
            {(
              [
                ['sessionStart', 'Session start'],
                ['sessionEnd', 'Session end'],
                ['breakStart', 'Break start'],
                ['breakEnd', 'Break end'],
                ['blockedApp', 'Blocked app launched']
              ] as const
            ).map(([k, label]) => (
              <div key={k} className="flex items-center justify-between px-4 py-2.5">
                <span className="text-[13px]">{label}</span>
                <Switch label={label} checked={draft.notifications[k]} onChange={(v) => set('notifications', { ...draft.notifications, [k]: v })} />
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="flex items-center justify-between py-4 -mx-6 px-6 -mb-6 border-t border-line sticky bottom-0 z-10 bg-card rounded-b-[22px]">
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" icon={<Copy className="size-4" />} onClick={async () => { const p = await run(() => call('profiles:duplicate', profile.id), 'Profile duplicated'); if (p) onDuplicated(p.id) }}>
            Duplicate
          </Button>
          <Button variant="ghost" size="sm" className="text-danger hover:text-danger" icon={<Trash2 className="size-4" />} onClick={() => setConfirmDelete(true)}>
            Delete
          </Button>
          {!isDefault && (
            <Button variant="ghost" size="sm" icon={<Check className="size-4" />} onClick={onMakeDefault}>
              Make default
            </Button>
          )}
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" icon={<FlaskConical className="size-4" />} loading={testing} onClick={test} title="Shows which running apps this profile would block. Closes nothing.">
            Test now
          </Button>
          <Button variant="primary" icon={<Save className="size-4" />} loading={saving} disabled={!dirty || !draft.name.trim()} onClick={save}>
            Save profile
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete “${profile.name}”?`}
        body="Its allow and block lists are removed. Applications themselves stay in your library, and past sessions are kept."
        confirmLabel="Delete profile"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          const ok = await run(() => call('profiles:delete', profile.id).then(() => true))
          setConfirmDelete(false)
          if (ok) onDeleted()
        }}
      />
    </Card>
  )
}

function NumberField({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <Field label={label}>
      <Input
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(e) => {
          const n = Math.round(Number(e.target.value))
          if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)))
        }}
      />
    </Field>
  )
}

const iconCache = new Map<string, string | null>()
export function AppIcon({ path, size = 32 }: { path: string | null; size?: number }) {
  const [src, setSrc] = useState<string | null>(path ? (iconCache.get(path) ?? null) : null)
  useEffect(() => {
    if (!path || iconCache.has(path)) return
    let alive = true
    call('apps:icon', path)
      .then((url) => {
        iconCache.set(path, url)
        if (alive) setSrc(url)
      })
      .catch(() => iconCache.set(path, null))
    return () => {
      alive = false
    }
  }, [path])
  return (
    <div className="rounded-lg bg-card-2 border border-line grid place-items-center shrink-0 overflow-hidden" style={{ width: size, height: size }}>
      {src ? <img src={src} alt="" className="size-[70%]" /> : <AppWindow className="size-[55%] text-faint" />}
    </div>
  )
}

// ── Applications ──────────────────────────────────────────────────────────

function AppsTab() {
  const run = useAction()
  const [v, setV] = useState(0)
  const apps = useLoad(() => call('apps:list'), [v])
  const profiles = useLoad(() => call('profiles:list'), [v])
  const [discoverOpen, setDiscoverOpen] = useState(false)
  const [runningOpen, setRunningOpen] = useState(false)
  const [removing, setRemoving] = useState<AppEntry | null>(null)

  const usage = (id: number) => {
    const blockedIn = profiles.data?.filter((p) => p.blockedAppIds.includes(id)).map((p) => p.name) ?? []
    const allowedIn = profiles.data?.filter((p) => p.allowedAppIds.includes(id)).map((p) => p.name) ?? []
    return { blockedIn, allowedIn }
  }

  return (
    <div className="space-y-5">
      <div className="flex gap-2">
        <Button variant="primary" icon={<Radar className="size-4" />} onClick={() => setDiscoverOpen(true)}>
          Scan installed apps
        </Button>
        <Button icon={<FileSearch className="size-4" />} onClick={async () => { const a = await run(() => call('apps:pick')); if (a) setV((x) => x + 1) }}>
          Add .exe manually
        </Button>
        <Button variant="ghost" icon={<AppWindow className="size-4" />} onClick={() => setRunningOpen(true)}>
          Add from running apps
        </Button>
      </div>

      <Card className="overflow-hidden">
        {apps.loading && !apps.data ? (
          <div className="p-6 space-y-2">
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        ) : apps.data?.length ? (
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wider text-muted border-b border-line">
                <th className="px-5 py-3 font-semibold">Application</th>
                <th className="px-3 py-3 font-semibold">Category</th>
                <th className="px-3 py-3 font-semibold">Status by profile</th>
                <th className="px-3 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {apps.data.map((a) => {
                const u = usage(a.id)
                return (
                  <tr key={a.id} className="hover:bg-card-2/40">
                    <td className="px-5 py-2.5">
                      <div className="flex items-center gap-3">
                        <AppIcon path={a.exePath} />
                        <div className="min-w-0">
                          <p className="font-semibold">{a.name}</p>
                          <p className="text-[11px] text-faint truncate max-w-[420px]" title={a.exePath ?? a.exeName}>
                            {a.exePath ?? a.exeName}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 w-44">
                      <Select<AppCategory> ariaLabel="Category" className="h-8 text-[12px]" value={a.category} onChange={async (c) => { await run(() => call('apps:updateCategory', { id: a.id, category: c })); setV((x) => x + 1) }} options={CATEGORIES} />
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {u.blockedIn.map((n) => (
                          <Badge key={`b${n}`} tone="danger">Blocked · {n}</Badge>
                        ))}
                        {u.allowedIn.map((n) => (
                          <Badge key={`a${n}`} tone="accent">Allowed · {n}</Badge>
                        ))}
                        {!u.blockedIn.length && !u.allowedIn.length && <span className="text-faint text-[12px]">Not used by any profile</span>}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <IconButton label={`Remove ${a.name}`} size="sm" onClick={() => setRemoving(a)}>
                        <Trash2 className="size-3.5" />
                      </IconButton>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        ) : (
          <EmptyState icon={<AppWindow className="size-6" />} title="Your app library is empty" body="Scan installed apps (from your Start menu) or add an .exe manually. Nothing is blocked until you choose it in a profile." action={<Button variant="primary" icon={<Radar className="size-4" />} onClick={() => setDiscoverOpen(true)}>Scan installed apps</Button>} />
        )}
      </Card>

      <EnforcementInfo />

      <DiscoverDialog open={discoverOpen} onClose={() => setDiscoverOpen(false)} existing={apps.data ?? []} profiles={profiles.data ?? []} onAdded={() => setV((x) => x + 1)} />
      <RunningDialog open={runningOpen} onClose={() => setRunningOpen(false)} />
      <ConfirmDialog
        open={!!removing}
        title={`Remove ${removing?.name}?`}
        body="It is removed from every profile's allow and block lists."
        confirmLabel="Remove"
        onCancel={() => setRemoving(null)}
        onConfirm={async () => {
          if (removing) await run(() => call('apps:remove', removing.id))
          setRemoving(null)
          setV((x) => x + 1)
        }}
      />
    </div>
  )
}

function EnforcementInfo() {
  return (
    <div className="grid grid-cols-2 gap-5 max-[1100px]:grid-cols-1">
      <Card className="p-5">
        <div className="flex items-center gap-2 mb-2">
          <ShieldCheck className="size-5 text-accent" />
          <p className="font-semibold">Built-in enforcement (no admin needed)</p>
        </div>
        <p className="text-[13px] text-muted leading-relaxed">
          While a focus session runs, FocusFlow watches running processes every 1–2 s. Blocked apps are asked to close, force-closed if they persist (Soft/Strict), and relaunches are caught and logged. Apps running as administrator cannot be closed without elevation — FocusFlow reports these instead of failing silently. Everything stops the moment the session is paused, ended, or FocusFlow exits.
        </p>
      </Card>
      <Card className="p-5">
        <div className="flex items-center gap-2 mb-2">
          <ShieldBan className="size-5 text-accent-2" />
          <p className="font-semibold">Stronger, OS-level enforcement (optional)</p>
        </div>
        <p className="text-[13px] text-muted leading-relaxed">
          Preventing an app from starting at all requires Windows policy: AppLocker (Pro/Enterprise/Education) or App Control for Business, configured by an administrator. FocusFlow does not apply these automatically — they persist beyond a session and can lock you out if misconfigured. See <code>docs/BLOCKING.md</code> for a safe, reversible setup.
        </p>
        <Button size="sm" variant="ghost" className="mt-2" icon={<ExternalLink className="size-3.5" />} onClick={() => call('app:openExternal', 'docs-blocking')}>
          Microsoft documentation
        </Button>
      </Card>
    </div>
  )
}

function DiscoverDialog({ open, onClose, existing, profiles, onAdded }: { open: boolean; onClose: () => void; existing: AppEntry[]; profiles: FocusProfile[]; onAdded: () => void }) {
  const run = useAction()
  const { toast } = useStore()
  const [refresh, setRefresh] = useState(0)
  const found = useLoad(() => (open ? call('apps:discover', { refresh: refresh > 0 }) : Promise.resolve([] as DiscoveredApp[])), [open, refresh])
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [blockIn, setBlockIn] = useState<string>('')
  const [adding, setAdding] = useState(false)
  const known = useMemo(() => new Set(existing.map((e) => (e.exePath ?? '').toLowerCase())), [existing])

  useEffect(() => {
    if (!open) return
    setPicked(new Set())
    setQ('')
  }, [open])

  const list = (found.data ?? []).filter((a) => !q || `${a.name} ${a.exeName}`.toLowerCase().includes(q.toLowerCase()))
  const suggest = () => setPicked(new Set((found.data ?? []).filter((a) => a.likelyDistracting && !known.has(a.exePath.toLowerCase())).map((a) => a.exePath)))

  const add = async () => {
    setAdding(true)
    const added: AppEntry[] = []
    for (const a of (found.data ?? []).filter((x) => picked.has(x.exePath))) {
      try {
        added.push(await call('apps:add', { name: a.name, exePath: a.exePath }))
      } catch (e) {
        toast({ kind: 'warning', title: `Skipped ${a.name}`, message: (e as Error).message })
      }
    }
    if (blockIn) {
      const p = profiles.find((x) => String(x.id) === blockIn)
      if (p) await run(() => call('profiles:save', { ...p, blockedAppIds: [...new Set([...p.blockedAppIds, ...added.map((a) => a.id)])], allowedAppIds: p.allowedAppIds.filter((id) => !added.some((a) => a.id === id)) }))
    }
    setAdding(false)
    toast({ kind: 'success', title: `Added ${added.length} app(s)`, message: blockIn ? `Blocked in ${profiles.find((x) => String(x.id) === blockIn)?.name}.` : 'Choose per profile whether to allow or block them.' })
    onAdded()
    onClose()
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Installed applications"
      width="max-w-3xl"
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[13px]">
            <span className="text-muted">Also block in</span>
            <Select<string> ariaLabel="Block in profile" className="h-9 w-48" value={blockIn} onChange={setBlockIn} options={[{ value: '', label: 'No profile (decide later)' }, ...profiles.map((p) => ({ value: String(p.id), label: p.name }))]} />
          </div>
          <Button variant="primary" loading={adding} disabled={!picked.size} onClick={add}>
            Add {picked.size || ''} selected
          </Button>
        </div>
      }
    >
      <div className="flex gap-2 mb-3">
        <div className="relative flex-1">
          <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <Input className="pl-9" placeholder="Search apps" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Button variant="secondary" onClick={suggest} title="Select games, social, chat and entertainment apps">
          Select likely distractions
        </Button>
        <Button variant="ghost" onClick={() => setRefresh((x) => x + 1)}>
          Rescan
        </Button>
      </div>
      <p className="text-[12px] text-faint mb-3">Found from your Start menu. These are suggestions only — you decide what gets restricted.</p>
      {found.loading ? (
        <div className="flex items-center gap-2 text-muted py-10 justify-center">
          <Spinner /> Scanning…
        </div>
      ) : (
        <div className="surface divide-y divide-line max-h-[420px] overflow-y-auto">
          {list.map((a) => {
            const already = known.has(a.exePath.toLowerCase())
            const on = picked.has(a.exePath)
            return (
              <label key={a.exePath} className={cx('flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-card-2/50', already && 'opacity-50 cursor-default')}>
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--accent)]"
                  disabled={already}
                  checked={on || already}
                  onChange={() =>
                    setPicked((s) => {
                      const n = new Set(s)
                      if (n.has(a.exePath)) n.delete(a.exePath)
                      else n.add(a.exePath)
                      return n
                    })
                  }
                />
                <AppIcon path={a.exePath} size={28} />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-[13px] truncate">{a.name}</p>
                  <p className="text-[11px] text-faint truncate">{a.exePath}</p>
                </div>
                <Badge tone={a.likelyDistracting ? 'warn' : 'neutral'}>{CATEGORY_LABEL[a.category]}</Badge>
                {already && <Badge>Added</Badge>}
              </label>
            )
          })}
          {list.length === 0 && <p className="text-center text-muted py-8 text-[13px]">No matching apps.</p>}
        </div>
      )}
    </Dialog>
  )
}

function RunningDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const running = useLoad(() => (open ? call('apps:running') : Promise.resolve([])), [open])
  const { toast } = useStore()
  return (
    <Dialog open={open} onClose={onClose} title="Running applications" width="max-w-lg">
      <p className="text-[13px] text-muted mb-3">
        Start the app you want to manage, then use <b>Add .exe manually</b> and pick its file — or check its name here. FocusFlow reads only process names and paths; nothing is recorded.
      </p>
      {running.loading ? (
        <Spinner />
      ) : (
        <div className="surface divide-y divide-line max-h-[360px] overflow-y-auto">
          {(running.data ?? []).map((p) => (
            <div key={p.pid} className="px-3 py-2 text-[13px] flex justify-between">
              <span>{p.name}</span>
              <button
                className="text-[12px] text-muted hover:text-fg"
                onClick={() => {
                  void navigator.clipboard.writeText(p.name)
                  toast({ kind: 'info', title: `Copied ${p.name}` })
                }}
              >
                Copy name
              </button>
            </div>
          ))}
          {running.data?.length === 0 && <p className="p-4 text-muted text-[13px]">Process list unavailable.</p>}
        </div>
      )}
    </Dialog>
  )
}

// ── Activity ──────────────────────────────────────────────────────────────

function ActivityTab() {
  const { dataVersion } = useStore()
  const events = useLoad(() => call('distractions:list', { limit: 300 }), [dataVersion])
  const label = { warned: 'Warned', closed: 'Closed', force_closed: 'Force-closed', failed: 'Could not close', override: 'Override' } as const
  const tone = { warned: 'warn', closed: 'accent', force_closed: 'accent', failed: 'danger', override: 'purple' } as const
  return (
    <Card className="overflow-hidden">
      {events.data?.length ? (
        <div className="divide-y divide-line">
          {events.data.map((e) => (
            <motion.div key={e.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-center gap-4 px-5 py-3 text-[13px]">
              <span className="text-faint tabular w-36 shrink-0">{new Date(e.occurredAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
              <span className="font-semibold w-48 truncate">{e.appName}</span>
              <Badge tone={tone[e.action]}>{label[e.action]}</Badge>
              <span className="text-muted truncate">{e.detail}</span>
            </motion.div>
          ))}
        </div>
      ) : (
        <EmptyState icon={<ShieldCheck className="size-6" />} title="No distractions logged" body="When a blocked app is opened during a focus session, it shows up here." />
      )}
    </Card>
  )
}
