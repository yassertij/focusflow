import { motion } from 'framer-motion'
import { Check, Copy, ExternalLink, KeyRound, Laptop2, ListMusic, LogOut, Music2, Play, RefreshCw, Search, Smartphone, Speaker, Star } from 'lucide-react'
import { useState } from 'react'
import type { SpotifyPlaylist } from '@shared/types'
import { call } from '@/lib/api'
import { usePlayback } from '@/lib/playback'
import { useAction, useLoad, useStore } from '@/lib/store'
import { Cover, ProgressBar, TransportControls, VolumeControl } from '@/components/Player'
import { Badge, Button, Callout, Card, cx, EmptyState, Field, IconButton, Input, PageHeader, SectionTitle, Skeleton, Spinner } from '@/components/ui'
import { Equalizer, GENRES, GenreDisc, type GenreKey } from '@/components/visuals'

export function SpotifyScreen() {
  const { spotify } = useStore()
  if (!spotify) return null
  return (
    <div className="p-8 max-w-[1400px] mx-auto">
      <PageHeader title="Spotify" subtitle="Your focus soundtrack, controlled from FocusFlow." actions={spotify.connected ? <AccountChip /> : null} />
      {spotify.connected ? (
        <Connected />
      ) : (
        <div className="space-y-6">
          <LocalNowPlaying />
          <SetupFlow />
        </div>
      )}
    </div>
  )
}

/** What the Spotify app on this PC is playing — no login needed (Windows media session). */
function LocalNowPlaying() {
  const { playback } = usePlayback()
  const track = playback?.track
  if (!track) return null
  return (
    <Card className="p-6 relative overflow-hidden">
      {track.image && <img src={track.image} alt="" className="absolute inset-0 size-full object-cover opacity-[0.14] blur-3xl scale-125 pointer-events-none" />}
      <div className="relative flex gap-7 items-center max-[1000px]:flex-col">
        <motion.div key={track.id} initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
          <Cover src={track.image} size={180} className="rounded-2xl shadow-2xl" />
        </motion.div>
        <div className="flex-1 min-w-0 w-full">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted flex items-center gap-2">
            {playback?.isPlaying ? (
              <>
                <Equalizer playing /> Now playing on this PC
              </>
            ) : (
              'Paused on this PC'
            )}
          </p>
          <h2 className="font-display text-[30px] font-semibold tracking-tight truncate mt-1">{track.name}</h2>
          <p className="text-muted text-[15px] truncate">{[track.artists, track.album].filter(Boolean).join(' · ')}</p>
          <div className="mt-5 flex flex-col items-start gap-3 max-w-xl">
            <TransportControls size="lg" />
            <ProgressBar />
          </div>
          <p className="text-[12px] text-faint mt-4">Read from the Spotify app through Windows — works on Spotify Free. Connecting below adds your playlists and autoplay.</p>
        </div>
      </div>
    </Card>
  )
}

function AccountChip() {
  const { spotify, setSpotify } = useStore()
  const run = useAction()
  return (
    <div className="flex items-center gap-3">
      <div className="flex items-center gap-2 h-10 pl-1.5 pr-3 rounded-full border border-line bg-card">
        {spotify?.user?.image ? <img src={spotify.user.image} alt="" className="size-7 rounded-full" /> : <div className="size-7 rounded-full bg-accent/20" />}
        <span className="font-semibold text-[13px]">{spotify?.user?.name ?? 'Connected'}</span>
        <Badge tone={spotify?.premium ? 'accent' : 'neutral'}>{spotify?.premium ? 'Premium' : (spotify?.user?.product ?? 'Free')}</Badge>
      </div>
      <IconButton
        label="Disconnect Spotify"
        onClick={async () => {
          const s = await run(() => call('spotify:disconnect'), 'Spotify disconnected')
          if (s) setSpotify(s)
        }}
      >
        <LogOut className="size-4" />
      </IconButton>
    </div>
  )
}

function SetupFlow() {
  const { spotify, setSpotify, toast } = useStore()
  const run = useAction()
  const settings = useLoad(() => call('spotify:settings'), [])
  const [clientId, setClientId] = useState('')
  const [connecting, setConnecting] = useState(false)
  const [copied, setCopied] = useState(false)
  const port = settings.data?.redirectPort ?? 8888
  const redirect = `http://127.0.0.1:${port}/callback`
  const configured = !!spotify?.configured

  const saveId = async () => {
    const s = await run(() => call('spotify:updateSettings', { clientId: clientId.trim() }))
    if (s) {
      setSpotify(await call('spotify:status'))
      settings.reload()
      toast({ kind: 'success', title: 'Client ID saved' })
    }
  }
  const connect = async () => {
    setConnecting(true)
    const s = await run(() => call('spotify:connect'))
    setConnecting(false)
    if (s) {
      setSpotify(s)
      toast({ kind: 'success', title: 'Spotify connected', message: s.user ? `Signed in as ${s.user.name}` : undefined })
    }
  }

  return (
    <div className="grid grid-cols-[1.1fr_1fr] max-[1100px]:grid-cols-1 gap-6">
      <Card className="p-8 relative overflow-hidden">
        <div className="absolute -right-16 -top-16 size-72 rounded-full bg-accent/10 blur-3xl" />
        <div className="relative">
          <div className="flex gap-3 mb-6">
            {(['deep', 'lofi', 'coding'] as GenreKey[]).map((g, i) => (
              <motion.div key={g} initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: i * 0.08 }}>
                <GenreDisc genre={g} size={72} />
              </motion.div>
            ))}
          </div>
          <h2 className="font-display text-[24px] font-semibold">Connect your Spotify account</h2>
          <p className="text-muted mt-2 leading-relaxed max-w-lg">
            FocusFlow uses Spotify's official sign-in (Authorization Code with PKCE). You log in on spotify.com — FocusFlow never sees your password, and tokens are encrypted with Windows DPAPI on this PC.
          </p>
          {spotify?.error && (
            <div className="mt-4">
              <Callout tone="warn" title="Spotify needs attention">
                {spotify.error}
              </Callout>
            </div>
          )}
          <div className="mt-6 flex gap-3">
            <Button variant="primary" size="lg" loading={connecting} disabled={!configured} onClick={connect} icon={<Music2 className="size-4" />}>
              {connecting ? 'Waiting for browser…' : 'Connect Spotify'}
            </Button>
            <Button variant="ghost" size="lg" icon={<ExternalLink className="size-4" />} onClick={() => call('spotify:openApp', { uri: null }).catch((e: Error) => toast({ kind: 'error', title: e.message }))}>
              Open Spotify app
            </Button>
          </div>
          {!configured && <p className="text-[12px] text-faint mt-3">Complete the one-time setup on the right first.</p>}
          {connecting && <p className="text-[12px] text-muted mt-3">Finish signing in in your browser. This window updates automatically.</p>}
        </div>
      </Card>

      <Card className="p-6">
        <SectionTitle>One-time setup</SectionTitle>
        <ol className="space-y-5 text-[13px]">
          <li className="flex gap-3">
            <Num n={1} done={configured} />
            <div className="flex-1">
              <p className="font-semibold">Create a Spotify app</p>
              <p className="text-muted mt-0.5">Open the Spotify Developer Dashboard, create an app and tick “Web API”.</p>
              <Button size="sm" className="mt-2" icon={<ExternalLink className="size-3.5" />} onClick={() => call('app:openExternal', 'spotify-dashboard')}>
                Open dashboard
              </Button>
            </div>
          </li>
          <li className="flex gap-3">
            <Num n={2} done={configured} />
            <div className="flex-1">
              <p className="font-semibold">Add this Redirect URI</p>
              <div className="mt-2 flex gap-2">
                <code className="flex-1 h-9 px-3 rounded-xl bg-bg-2 border border-line flex items-center text-[12px] select-text">{redirect}</code>
                <IconButton
                  label="Copy redirect URI"
                  size="sm"
                  className="size-9"
                  onClick={() => {
                    void navigator.clipboard.writeText(redirect)
                    setCopied(true)
                    setTimeout(() => setCopied(false), 1500)
                  }}
                >
                  {copied ? <Check className="size-4 text-accent" /> : <Copy className="size-4" />}
                </IconButton>
              </div>
              <p className="text-faint mt-1.5">In Development Mode, also add your Spotify account under “Users and Access”.</p>
            </div>
          </li>
          <li className="flex gap-3">
            <Num n={3} done={configured} />
            <div className="flex-1">
              <Field label="Paste the app's Client ID" hint="Public identifier — no client secret is needed or stored.">
                <div className="flex gap-2">
                  <Input placeholder={settings.data?.clientId ? `Saved: ${settings.data.clientId.slice(0, 6)}…` : 'e.g. 8f1c0e…'} value={clientId} onChange={(e) => setClientId(e.target.value)} />
                  <Button onClick={saveId} disabled={!/^[A-Za-z0-9]{16,64}$/.test(clientId.trim())} icon={<KeyRound className="size-4" />}>
                    Save
                  </Button>
                </div>
              </Field>
            </div>
          </li>
        </ol>
      </Card>
    </div>
  )
}

function Num({ n, done }: { n: number; done: boolean }) {
  return <span className={cx('size-7 shrink-0 rounded-full grid place-items-center text-[12px] font-bold border', done ? 'bg-accent text-black border-accent' : 'border-line-strong text-muted')}>{done ? <Check className="size-4" /> : n}</span>
}

function Connected() {
  const { spotify, toast } = useStore()
  const { playback, error, refresh } = usePlayback()
  const run = useAction()
  const sp = useLoad(() => call('spotify:settings'), [])
  const playlists = useLoad(() => call('spotify:playlists'), [])
  const devices = useLoad(() => call('spotify:devices'), [playback?.device?.id])
  const [genre, setGenre] = useState<GenreKey | null>(null)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SpotifyPlaylist[] | null>(null)
  const [searching, setSearching] = useState(false)
  const track = playback?.track

  const search = async (q: string, g: GenreKey | null) => {
    setGenre(g)
    setSearching(true)
    const r = await run(() => call('spotify:search', { query: q }))
    setSearching(false)
    setResults(r ?? [])
  }

  const play = async (p: SpotifyPlaylist) => {
    if (!spotify?.premium) {
      await run(() => call('spotify:openApp', { uri: p.uri }))
      toast({ kind: 'info', title: 'Opened in Spotify', message: 'Starting playback remotely requires Premium, so the playlist was opened in the Spotify app.' })
      return
    }
    const ok = await run(() => call('spotify:playContext', { uri: p.uri, deviceId: null }).then(() => true))
    if (ok) setTimeout(() => void refresh(), 700)
  }

  const setDefault = async (p: SpotifyPlaylist) => {
    const r = await run(() => call('spotify:updateSettings', { defaultPlaylistUri: p.uri, defaultPlaylistName: p.name }), `“${p.name}” is your focus playlist`)
    if (r) sp.reload()
  }

  const DeviceIcon = (type: string) => (type === 'Smartphone' ? Smartphone : type === 'Speaker' ? Speaker : Laptop2)

  return (
    <div className="space-y-8">
      {spotify?.error ? (
        <Callout tone="warn" title="Spotify Web API unavailable — showing the Spotify app on this PC instead">
          {spotify.error}
        </Callout>
      ) : !spotify?.premium && (
        <Callout tone="warn" title="Spotify Free account">
          Spotify only allows remote playback control (play, skip, volume, shuffle, starting playlists) for Premium accounts. Play/pause and skip below are sent as Windows media keys to the Spotify app instead, and playlists open in the app.
        </Callout>
      )}

      {/* Now playing hero */}
      <Card className="p-6 relative overflow-hidden">
        {track?.image && <img src={track.image} alt="" className="absolute inset-0 size-full object-cover opacity-[0.12] blur-3xl scale-125 pointer-events-none" />}
        <div className="relative flex gap-8 items-center max-[1000px]:flex-col">
          <motion.div key={track?.id ?? 'none'} initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
            <Cover src={track?.image} size={240} className="rounded-2xl shadow-2xl" />
          </motion.div>
          <div className="flex-1 min-w-0 w-full">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted flex items-center gap-2">{playback?.isPlaying ? <><Equalizer playing /> Now playing</> : 'Paused'}</p>
            <h2 className="font-display text-[34px] font-semibold tracking-tight truncate mt-1">{track?.name ?? 'Nothing playing'}</h2>
            <p className="text-muted text-[15px] truncate">{track ? `${track.artists} · ${track.album}` : error?.message ?? 'Start Spotify on this PC or any device, then press play.'}</p>
            <div className="mt-6 flex flex-col items-center gap-3 max-w-xl">
              <TransportControls size="lg" />
              <ProgressBar />
            </div>
            <div className="mt-5 flex items-center gap-4 flex-wrap">
              <VolumeControl />
              <div className="flex items-center gap-2">
                {(devices.data ?? []).map((d) => {
                  const Icon = DeviceIcon(d.type)
                  return (
                    <button
                      key={d.id}
                      disabled={d.isActive || !spotify?.premium}
                      onClick={async () => {
                        await run(() => call('spotify:transfer', d.id))
                        setTimeout(() => void refresh(), 800)
                      }}
                      className={cx('h-8 px-3 rounded-full border text-[12px] font-semibold flex items-center gap-1.5 transition', d.isActive ? 'border-accent/50 text-accent bg-accent/10' : 'border-line text-muted hover:text-fg disabled:opacity-50')}
                      title={d.isActive ? 'Active device' : spotify?.premium ? `Play on ${d.name}` : 'Switching devices requires Premium'}
                    >
                      <Icon className="size-3.5" /> {d.name}
                    </button>
                  )
                })}
                {devices.data?.length === 0 && <span className="text-[12px] text-faint">No devices online — open Spotify on this PC.</span>}
              </div>
              <Button variant="ghost" size="sm" icon={<ExternalLink className="size-3.5" />} onClick={() => run(() => call('spotify:openApp', { uri: null }))}>
                Open Spotify app
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* Focus categories */}
      <section>
        <SectionTitle
          action={
            <div className="flex gap-2 w-80">
              <Input placeholder="Search playlists…" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && query.trim() && search(query.trim(), null)} />
              <IconButton label="Search" onClick={() => query.trim() && search(query.trim(), null)}>
                <Search className="size-4" />
              </IconButton>
            </div>
          }
        >
          Focus moods
        </SectionTitle>
        <p className="text-[12px] text-faint -mt-2 mb-4">Suggestions that search Spotify for real playlists — FocusFlow does not invent playlists.</p>
        <div className="grid grid-cols-6 max-[1300px]:grid-cols-3 gap-4">
          {GENRES.map((g) => (
            <button key={g.key} onClick={() => search(g.query, g.key)} className={cx('group card p-4 flex flex-col items-center gap-3 transition hover:border-line-strong', genre === g.key && 'border-accent/50')}>
              <GenreDisc genre={g.key} size={92} dim={genre !== null && genre !== g.key} />
              <div className="text-center">
                <p className="font-semibold text-[13px]">{g.label}</p>
                <p className="text-[11px] text-faint">{g.hint}</p>
              </div>
            </button>
          ))}
        </div>
        {(searching || results) && (
          <div className="mt-5">
            {searching ? (
              <div className="grid grid-cols-5 gap-4">
                {[0, 1, 2, 3, 4].map((i) => (
                  <Skeleton key={i} className="h-56" />
                ))}
              </div>
            ) : results && results.length ? (
              <PlaylistGrid items={results} onPlay={play} onDefault={setDefault} defaultUri={sp.data?.defaultPlaylistUri ?? null} />
            ) : (
              <p className="text-muted text-[13px]">No playlists available for that search. Some Spotify-curated playlists are not accessible to third-party apps.</p>
            )}
          </div>
        )}
      </section>

      {/* Library */}
      <section>
        <SectionTitle action={<IconButton label="Refresh playlists" size="sm" onClick={playlists.reload}><RefreshCw className="size-3.5" /></IconButton>}>Your playlists</SectionTitle>
        {sp.data?.defaultPlaylistName && (
          <p className="text-[13px] text-muted mb-3 flex items-center gap-2">
            <Star className="size-4 text-accent fill-current" /> Default focus playlist: <b className="text-fg">{sp.data.defaultPlaylistName}</b>
          </p>
        )}
        {playlists.loading && !playlists.data ? (
          <div className="flex items-center gap-2 text-muted">
            <Spinner /> Loading playlists…
          </div>
        ) : playlists.error ? (
          <Callout tone="warn" title="Could not load playlists">{playlists.error}</Callout>
        ) : playlists.data?.length ? (
          <PlaylistGrid items={playlists.data} onPlay={play} onDefault={setDefault} defaultUri={sp.data?.defaultPlaylistUri ?? null} />
        ) : (
          <EmptyState icon={<ListMusic className="size-6" />} title="No playlists in your library" body="Save or create playlists in Spotify and they will appear here." />
        )}
      </section>
    </div>
  )
}

function PlaylistGrid({ items, onPlay, onDefault, defaultUri }: { items: SpotifyPlaylist[]; onPlay: (p: SpotifyPlaylist) => void; onDefault: (p: SpotifyPlaylist) => void; defaultUri: string | null }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-4">
      {items.map((p) => (
        <div key={p.id} className="group card p-3 hover:bg-card-hover transition relative">
          <div className="relative">
            <Cover src={p.image} size={300} className="!w-full !h-auto aspect-square" />
            <button aria-label={`Play ${p.name}`} onClick={() => onPlay(p)} className="absolute right-2 bottom-2 size-11 rounded-full bg-accent text-black grid place-items-center shadow-xl opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 focus:opacity-100 transition">
              <Play className="size-5 fill-current ml-0.5" />
            </button>
          </div>
          <p className="font-semibold text-[13px] truncate mt-3">{p.name}</p>
          <div className="flex items-center justify-between">
            <p className="text-[12px] text-muted truncate">{p.owner}{p.trackCount !== null ? ` · ${p.trackCount} tracks` : ''}</p>
            <button aria-label="Use as default focus playlist" title="Use as default focus playlist" onClick={() => onDefault(p)} className={cx('p-1 transition', defaultUri === p.uri ? 'text-accent' : 'text-faint hover:text-fg')}>
              <Star className={cx('size-4', defaultUri === p.uri && 'fill-current')} />
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}
