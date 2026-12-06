import type { SpotifyPlayback } from '@shared/types'
import type { NativeHelper } from './native-helper'

/**
 * Reads what the Spotify desktop app is playing from Windows' media session
 * (the same data the volume flyout shows) via the native helper.
 * Works on Spotify Free, needs no Web API, no Client ID and no network.
 */
interface NowReply {
  ok: boolean
  app?: string | null
  title?: string
  artist?: string
  album?: string
  status?: string
  positionMs?: number
  durationMs?: number
  key?: string
  thumb?: string | null
}

function toDataUrl(b64: string): string {
  const mime = b64.startsWith('/9j/') ? 'image/jpeg' : b64.startsWith('R0lG') ? 'image/gif' : b64.startsWith('UklG') ? 'image/webp' : 'image/png'
  return `data:${mime};base64,${b64}`
}

export class MediaSession {
  private image: { key: string; url: string | null } | null = null
  private cache: { at: number; value: SpotifyPlayback | null } | null = null
  /** Online cover lookups, by track key: string = found, null = none, Promise = pending. */
  private covers = new Map<string, string | null | Promise<void>>()

  constructor(
    private readonly helper: NativeHelper,
    private readonly coverFallback: { enabled: () => boolean; lookup: (artist: string, title: string) => Promise<string | null> } | null = null
  ) {
    // A restarted helper has no memory of the last cover it sent.
    const prev = helper.onRestart
    helper.onRestart = () => {
      prev?.()
      this.image = null
    }
  }

  get available() {
    return this.helper.available
  }

  /** Current Spotify playback, or null when Spotify is not playing anything. */
  async playback(): Promise<SpotifyPlayback | null> {
    // Main window and widget both poll; share one answer per second.
    if (this.cache && Date.now() - this.cache.at < 900) return this.cache.value
    const r = (await this.helper.request('now')) as NowReply
    let value: SpotifyPlayback | null = null
    if (r.ok && r.app && /spotify/i.test(r.app) && r.title) {
      if (r.thumb !== undefined) this.image = { key: r.key ?? '', url: r.thumb ? toDataUrl(r.thumb) : null }
      else if (this.image?.key !== r.key) void this.helper.request('reset')
      const own = this.image && this.image.key === r.key ? this.image.url : null
      value = {
        source: 'windows',
        isPlaying: r.status === 'Playing',
        progressMs: r.positionMs ?? 0,
        fetchedAt: Date.now(),
        track: {
          id: r.key ?? r.title,
          name: r.title,
          artists: r.artist ?? '',
          album: r.album ?? '',
          image: own ?? this.fallbackCover(r.key ?? r.title, r.artist ?? '', r.title),
          durationMs: r.durationMs && r.durationMs > 0 ? r.durationMs : 0,
          uri: ''
        },
        device: { id: null, name: 'This PC', type: 'Computer', volume: null, supportsVolume: false },
        shuffle: false,
        repeat: 'off',
        contextUri: null
      }
    }
    this.cache = { at: Date.now(), value }
    return value
  }

  /** Returns a found cover, or starts a background lookup (picked up by the next poll). */
  private fallbackCover(key: string, artist: string, title: string): string | null {
    if (!this.coverFallback?.enabled() || !artist) return null
    const known = this.covers.get(key)
    if (typeof known === 'string') return known
    if (known === null || known instanceof Promise) return null
    const pending = this.coverFallback
      .lookup(artist, title)
      .then((url) => {
        this.covers.set(key, url)
        if (url) this.cache = null
      })
      .catch(() => {
        this.covers.set(key, null)
      })
    this.covers.set(key, pending)
    if (this.covers.size > 200) this.covers.delete(this.covers.keys().next().value!)
    return null
  }

  async command(cmd: 'playpause' | 'next' | 'previous'): Promise<boolean> {
    this.cache = null
    const r = await this.helper.request(cmd)
    return r.ok
  }
}
