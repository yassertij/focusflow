import { Laptop2, Music2, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume1, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useState } from 'react'
import { liveProgress, mmss, usePlayback } from '@/lib/playback'
import { useNow, useStore } from '@/lib/store'
import { cx, IconButton } from './ui'
import { Equalizer } from './visuals'

/** Album art with graceful fallback (CSP allows Spotify's image CDN only). */
export function Cover({ src, size, className }: { src: string | null | undefined; size: number; className?: string }) {
  const [broken, setBroken] = useState(false)
  useEffect(() => setBroken(false), [src])
  return src && !broken ? (
    <img src={src} alt="" width={size} height={size} onError={() => setBroken(true)} className={cx('object-cover shrink-0 rounded-xl bg-card-2', className)} style={{ width: size, height: size }} draggable={false} />
  ) : (
    <div className={cx('rounded-xl bg-card-2 border border-line grid place-items-center text-faint shrink-0', className)} style={{ width: size, height: size }}>
      <Music2 style={{ width: size * 0.35, height: size * 0.35 }} />
    </div>
  )
}

export function ProgressBar({ compact }: { compact?: boolean }) {
  const { playback, control } = usePlayback()
  const now = useNow(!!playback?.isPlaying, 500)
  const [drag, setDrag] = useState<number | null>(null)
  if (!playback?.track || playback.track.durationMs <= 0) return null
  const canSeek = playback.source === 'web'
  const dur = playback.track.durationMs
  const pos = drag ?? liveProgress(playback, now)
  const fill = `${(pos / dur) * 100}%`
  return (
    <div className={cx('flex items-center gap-2 w-full', compact ? 'text-[11px]' : 'text-[12px]')}>
      <span className="text-faint tabular w-10 text-right">{mmss(pos)}</span>
      <input
        type="range"
        aria-label="Seek"
        className="range flex-1"
        min={0}
        max={dur}
        value={pos}
        disabled={!canSeek}
        title={canSeek ? undefined : 'Seeking needs a Spotify Premium connection'}
        style={{ ['--fill' as string]: fill }}
        onChange={(e) => setDrag(Number(e.target.value))}
        onMouseUp={() => {
          if (drag !== null) void control({ action: 'seek', value: Math.round(drag) })
          setDrag(null)
        }}
        onKeyUp={() => {
          if (drag !== null) void control({ action: 'seek', value: Math.round(drag) })
          setDrag(null)
        }}
      />
      <span className="text-faint tabular w-10">{mmss(dur)}</span>
    </div>
  )
}

export function TransportControls({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const { playback, control, mediaKey } = usePlayback()
  const { spotify } = useStore()
  // Full remote control only through the Web API on Premium; otherwise talk to the local Spotify app.
  const premium = !!spotify?.premium && playback?.source !== 'windows'
  const playing = !!playback?.isPlaying
  const toggle = () => (premium ? control({ action: playing ? 'pause' : 'play' }) : mediaKey('playpause'))
  const next = () => (premium ? control({ action: 'next' }) : mediaKey('next'))
  const prev = () => (premium ? control({ action: 'previous' }) : mediaKey('previous'))
  const big = size === 'lg'
  const RepeatIcon = playback?.repeat === 'track' ? Repeat1 : Repeat
  return (
    <div className={cx('flex items-center', big ? 'gap-5' : 'gap-3')}>
      <button
        aria-label="Shuffle"
        aria-pressed={playback?.shuffle}
        disabled={!premium || !playback}
        onClick={() => playback && control({ action: 'shuffle', value: !playback.shuffle })}
        className={cx('relative p-1.5 transition disabled:opacity-30', playback?.shuffle ? 'text-accent' : 'text-muted hover:text-fg')}
        title={premium ? 'Shuffle' : 'Shuffle requires Spotify Premium'}
      >
        <Shuffle className={big ? 'size-5' : 'size-4'} />
        {playback?.shuffle && <span className="absolute left-1/2 -bottom-0.5 size-1 -translate-x-1/2 rounded-full bg-accent" />}
      </button>
      <button aria-label="Previous track" onClick={prev} className="p-1.5 text-muted hover:text-fg transition">
        <SkipBack className={cx(big ? 'size-6' : 'size-5', 'fill-current')} />
      </button>
      <button
        aria-label={playing ? 'Pause' : 'Play'}
        onClick={toggle}
        className={cx('rounded-full bg-fg text-bg grid place-items-center hover:scale-105 active:scale-95 transition', big ? 'size-14' : 'size-9')}
      >
        {playing ? <Pause className={cx(big ? 'size-6' : 'size-4', 'fill-current')} /> : <Play className={cx(big ? 'size-6' : 'size-4', 'fill-current ml-0.5')} />}
      </button>
      <button aria-label="Next track" onClick={next} className="p-1.5 text-muted hover:text-fg transition">
        <SkipForward className={cx(big ? 'size-6' : 'size-5', 'fill-current')} />
      </button>
      <button
        aria-label="Repeat"
        disabled={!premium || !playback}
        onClick={() => playback && control({ action: 'repeat', value: playback.repeat === 'off' ? 'context' : playback.repeat === 'context' ? 'track' : 'off' })}
        className={cx('relative p-1.5 transition disabled:opacity-30', playback && playback.repeat !== 'off' ? 'text-accent' : 'text-muted hover:text-fg')}
        title={premium ? 'Repeat' : 'Repeat requires Spotify Premium'}
      >
        <RepeatIcon className={big ? 'size-5' : 'size-4'} />
        {playback && playback.repeat !== 'off' && <span className="absolute left-1/2 -bottom-0.5 size-1 -translate-x-1/2 rounded-full bg-accent" />}
      </button>
    </div>
  )
}

export function VolumeControl() {
  const { playback, control } = usePlayback()
  const { spotify } = useStore()
  const [local, setLocal] = useState<number | null>(null)
  const dev = playback?.device
  if (!dev || playback?.source === 'windows') return null
  const supported = !!spotify?.premium && dev.supportsVolume && dev.volume !== null
  const vol = local ?? dev.volume ?? 0
  const Icon = vol === 0 ? VolumeX : vol < 50 ? Volume1 : Volume2
  return (
    <div className="flex items-center gap-2 w-36" title={supported ? `Volume ${vol}%` : 'Volume control needs Spotify Premium and a device that supports it'}>
      <Icon className="size-4 text-muted shrink-0" />
      <input
        type="range"
        aria-label="Volume"
        className="range flex-1"
        min={0}
        max={100}
        disabled={!supported}
        value={vol}
        style={{ ['--fill' as string]: `${vol}%`, opacity: supported ? 1 : 0.4 }}
        onChange={(e) => setLocal(Number(e.target.value))}
        onMouseUp={() => {
          if (local !== null) void control({ action: 'volume', value: local })
          setLocal(null)
        }}
      />
    </div>
  )
}

/** Persistent bottom bar, like Spotify's own now-playing bar. */
export function MiniPlayer() {
  const { spotify, navigate } = useStore()
  const { playback } = usePlayback()
  if (!spotify?.connected && !playback?.track) return null
  const track = playback?.track
  return (
    <div className="h-[76px] shrink-0 border-t border-line bg-bg-2/80 backdrop-blur-xl px-4 grid grid-cols-[1fr_auto_1fr] items-center gap-6">
      <button onClick={() => navigate('spotify')} className="flex items-center gap-3 min-w-0 text-left group">
        <Cover src={track?.image} size={48} className="rounded-lg" />
        <div className="min-w-0">
          <p className="text-[13px] font-semibold truncate group-hover:underline flex items-center gap-2">
            {track ? track.name : 'Nothing playing'}
            {playback?.isPlaying && <Equalizer playing />}
          </p>
          <p className="text-[12px] text-muted truncate">{track ? track.artists : 'Start Spotify on any device'}</p>
        </div>
      </button>
      <div className="flex flex-col items-center gap-1 w-[min(46vw,520px)]">
        <TransportControls />
        <ProgressBar compact />
      </div>
      <div className="flex items-center justify-end gap-3 text-muted">
        {playback?.device && (
          <span className="hidden xl:flex items-center gap-1.5 text-[12px] text-accent">
            <Laptop2 className="size-3.5" /> {playback.device.name}
          </span>
        )}
        <VolumeControl />
      </div>
    </div>
  )
}

export { IconButton }
