import { Info, Music2, Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { useEffect, useState } from 'react'
import { call } from '@/lib/api'
import { cx } from '@/components/ui'
import type { WidgetData } from './useWidgetData'

/**
 * Real Spotify playback: Web API on Premium, otherwise the Spotify app on this
 * PC through Windows' media session. Shows an explicit state when nothing plays.
 */
export function SpotifySection({ data, onError }: { data: WidgetData; onError: (m: string) => void }) {
  const p = data.playback
  const track = p?.track ?? null
  const viaWeb = !!data.spotify?.premium && p?.source === 'web'

  const control = async (action: 'playpause' | 'next' | 'previous') => {
    try {
      if (viaWeb) {
        const c = action === 'playpause' ? ({ action: p?.isPlaying ? 'pause' : 'play' } as const) : ({ action } as const)
        const next = await call('spotify:control', c)
        if (next) data.setPlayback(next)
      } else {
        if (action === 'playpause' && p) data.setPlayback({ ...p, isPlaying: !p.isPlaying })
        await call('spotify:mediaKey', action)
        setTimeout(() => void data.refreshPlayback(), 700)
      }
    } catch (e) {
      onError((e as Error).message)
      void data.refreshPlayback()
    }
  }

  if (!track)
    return (
      <div className="no-drag flex items-center gap-3 h-[52px]">
        <div className="size-[52px] rounded-xl bg-card-2 border border-line grid place-items-center text-faint shrink-0">
          <Music2 className="size-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] font-semibold">Spotify n'est pas en lecture</p>
          <p className="text-[11.5px] text-muted truncate">
            {data.spotify?.connected || data.spotify?.configured ? "Lancez un morceau dans l'application Spotify." : 'Ouvrez Spotify sur ce PC — aucune connexion requise.'}
          </p>
        </div>
        <button onClick={() => void call('spotify:openApp', { uri: null }).catch((e: Error) => onError(e.message))} className="ff-btn h-8 px-3 rounded-full text-[12px] font-semibold border border-line bg-card-2/60 shrink-0">
          Ouvrir Spotify
        </button>
      </div>
    )

  return (
    <div className="no-drag flex items-center gap-3 h-[52px]">
      <Cover src={track.image} key={track.id} />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold truncate" title={track.name}>
          {track.name}
        </p>
        <p className="text-[11.5px] text-muted truncate" title={track.artists}>
          {track.artists}
        </p>
      </div>
      <div className="flex items-center gap-0.5 shrink-0">
        <button onClick={() => void control('previous')} aria-label="Piste précédente" title="Piste précédente" className="ff-btn size-8 rounded-full grid place-items-center text-muted">
          <SkipBack className="size-4 fill-current" />
        </button>
        <button onClick={() => void control('playpause')} aria-label={p?.isPlaying ? 'Pause' : 'Lecture'} title={p?.isPlaying ? 'Pause' : 'Lecture'} className="size-9 rounded-full grid place-items-center bg-fg text-bg hover:scale-105 active:scale-95 transition-transform">
          {p?.isPlaying ? <Pause className="size-4 fill-current" /> : <Play className="size-4 fill-current ml-0.5" />}
        </button>
        <button onClick={() => void control('next')} aria-label="Piste suivante" title="Piste suivante" className="ff-btn size-8 rounded-full grid place-items-center text-muted">
          <SkipForward className="size-4 fill-current" />
        </button>
        <button onClick={() => void call('app:show', 'spotify')} aria-label="Informations de lecture" title={`${track.name} — ${track.artists}${track.album ? ` · ${track.album}` : ''}\nOuvrir le lecteur complet`} className="ff-btn size-8 rounded-full grid place-items-center text-faint">
          <Info className="size-4" />
        </button>
      </div>
    </div>
  )
}

function Cover({ src }: { src: string | null }) {
  const [broken, setBroken] = useState(false)
  useEffect(() => setBroken(false), [src])
  return src && !broken ? (
    <img src={src} alt="" onError={() => setBroken(true)} className="size-[52px] rounded-xl object-cover shrink-0 shadow-lg ff-fade-in" draggable={false} />
  ) : (
    <div className={cx('size-[52px] rounded-xl shrink-0 grid place-items-center bg-card-2 text-faint')}>
      <Music2 className="size-5" />
    </div>
  )
}
