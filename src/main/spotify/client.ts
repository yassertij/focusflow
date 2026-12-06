import crypto from 'node:crypto'
import http from 'node:http'
import { EventEmitter } from 'node:events'
import type { SpotifyDevice, SpotifyPlayback, SpotifyPlaylist, SpotifySettings, SpotifyStatus, SpotifyTrack } from '@shared/types'
import { authorizeUrl, challengeFor, createVerifier, redirectUriFor } from './pkce'
import type { SpotifyTokens, TokenStore } from './tokens'

const API = 'https://api.spotify.com/v1'
const TOKEN_URL = 'https://accounts.spotify.com/api/token'

export class SpotifyError extends Error {
  constructor(
    message: string,
    readonly code: 'not_configured' | 'not_connected' | 'premium_required' | 'owner_premium_required' | 'no_device' | 'rate_limited' | 'auth_failed' | 'network' | 'api'
  ) {
    super(message)
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any

/**
 * Spotify Web API client using Authorization Code + PKCE (no client secret).
 * Network requests made here — and only here — are documented in docs/NETWORK.md.
 */
export class SpotifyClient extends EventEmitter {
  private user: SpotifyStatus['user'] = null
  private lastError: string | null = null
  private refreshing: Promise<SpotifyTokens> | null = null
  private authServer: http.Server | null = null

  constructor(
    private readonly tokens: TokenStore,
    private readonly getSettings: () => SpotifySettings,
    private readonly openBrowser: (url: string) => Promise<void>
  ) {
    super()
  }

  status(): SpotifyStatus {
    const configured = this.getSettings().clientId.length > 0
    const connected = configured && this.tokens.load() !== null
    return {
      configured,
      connected,
      user: connected ? this.user : null,
      premium: this.user?.product === 'premium',
      error: this.lastError
    }
  }

  private changed() {
    this.emit('changed', this.status())
  }

  async connect(): Promise<SpotifyStatus> {
    const { clientId, redirectPort } = this.getSettings()
    if (!clientId) throw new SpotifyError('Add your Spotify Client ID in Settings first.', 'not_configured')
    this.authServer?.close()
    const verifier = createVerifier()
    const state = crypto.randomBytes(16).toString('hex')
    const redirectUri = redirectUriFor(redirectPort)

    const code = await new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => {
        server.close()
        reject(new SpotifyError('Spotify login timed out. Try again.', 'auth_failed'))
      }, 5 * 60_000)
      const server = http.createServer((req, res) => {
        const url = new URL(req.url ?? '/', redirectUri)
        if (url.pathname !== '/callback') {
          res.writeHead(404).end()
          return
        }
        const err = url.searchParams.get('error')
        const ok = !err && url.searchParams.get('state') === state && url.searchParams.get('code')
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(callbackPage(ok ? 'FocusFlow is connected to Spotify. You can close this tab.' : 'Spotify login was cancelled or failed. Return to FocusFlow and try again.'))
        clearTimeout(timeout)
        server.close()
        if (ok) resolve(url.searchParams.get('code')!)
        else reject(new SpotifyError(err === 'access_denied' ? 'Spotify access was denied.' : 'Spotify login failed (state mismatch).', 'auth_failed'))
      })
      server.on('error', (e: NodeJS.ErrnoException) => {
        clearTimeout(timeout)
        reject(
          new SpotifyError(
            e.code === 'EADDRINUSE' ? `Port ${redirectPort} is in use. Change the redirect port in Settings (and in your Spotify app).` : e.message,
            'auth_failed'
          )
        )
      })
      server.listen(redirectPort, '127.0.0.1', () => {
        this.openBrowser(authorizeUrl({ clientId, redirectUri, challenge: challengeFor(verifier), state })).catch(reject)
      })
      this.authServer = server
    })

    const json = await this.tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: clientId, code_verifier: verifier })
    this.tokens.save({
      accessToken: json.access_token,
      refreshToken: json.refresh_token,
      expiresAt: Date.now() + json.expires_in * 1000,
      scope: json.scope ?? ''
    })
    this.lastError = null
    await this.loadProfile()
    this.changed()
    return this.status()
  }

  disconnect(): SpotifyStatus {
    this.tokens.clear()
    this.user = null
    this.lastError = null
    this.changed()
    return this.status()
  }

  private async tokenRequest(body: Record<string, string>): Promise<Json> {
    let res: Response
    try {
      res = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(body).toString()
      })
    } catch {
      throw new SpotifyError('Could not reach Spotify. Check your internet connection.', 'network')
    }
    const json = (await res.json().catch(() => ({}))) as Json
    if (!res.ok) {
      const msg = json.error_description || json.error || `HTTP ${res.status}`
      throw new SpotifyError(`Spotify authentication failed: ${msg}`, 'auth_failed')
    }
    return json
  }

  private async accessToken(): Promise<string> {
    const t = this.tokens.load()
    if (!t) throw new SpotifyError('Spotify is not connected.', 'not_connected')
    if (t.expiresAt - 60_000 > Date.now()) return t.accessToken
    this.refreshing ??= (async () => {
      try {
        const json = await this.tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refreshToken, client_id: this.getSettings().clientId })
        const next: SpotifyTokens = {
          accessToken: json.access_token,
          refreshToken: json.refresh_token ?? t.refreshToken,
          expiresAt: Date.now() + json.expires_in * 1000,
          scope: json.scope ?? t.scope
        }
        this.tokens.save(next)
        return next
      } catch (e) {
        if (e instanceof SpotifyError && e.code === 'auth_failed') {
          // Refresh token revoked or expired: require a fresh login.
          this.tokens.clear()
          this.user = null
          this.lastError = 'Your Spotify session expired. Please reconnect.'
          this.changed()
        }
        throw e
      } finally {
        this.refreshing = null
      }
    })()
    return (await this.refreshing).accessToken
  }

  private async api(method: string, pathAndQuery: string, body?: unknown, retried = false): Promise<Json | null> {
    const token = await this.accessToken()
    let res: Response
    try {
      res = await fetch(`${API}${pathAndQuery}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined
      })
    } catch {
      throw new SpotifyError('Could not reach Spotify. Check your internet connection.', 'network')
    }
    if (res.status === 401 && !retried) {
      const t = this.tokens.load()
      if (t) this.tokens.save({ ...t, expiresAt: 0 })
      return this.api(method, pathAndQuery, body, true)
    }
    if (res.status === 429) {
      const wait = Number(res.headers.get('Retry-After') ?? '1')
      if (!retried && wait <= 5) {
        await new Promise((r) => setTimeout(r, wait * 1000))
        return this.api(method, pathAndQuery, body, true)
      }
      throw new SpotifyError('Spotify is rate limiting requests. Try again in a moment.', 'rate_limited')
    }
    if (res.status === 204 || res.status === 202) return null
    const text = await res.text()
    let json: Json = null
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      json = { error: { message: text } }
    }
    if (!res.ok) {
      if (res.status === 403 && /premium subscription required for the owner/i.test(text)) {
        const msg =
          'Spotify blocks this Client ID: the account that created the app in the Spotify Developer Dashboard needs Premium. Track info still shows from the Spotify app on this PC.'
        if (this.lastError !== msg) {
          this.lastError = msg
          this.changed()
        }
        throw new SpotifyError(msg, 'owner_premium_required')
      }
      const reason: string = json?.error?.reason ?? ''
      const message: string = json?.error?.message ?? `HTTP ${res.status}`
      if (res.status === 403 && (reason === 'PREMIUM_REQUIRED' || /premium/i.test(message)))
        throw new SpotifyError('Playback control requires Spotify Premium. Use the media keys below to control the Spotify app instead.', 'premium_required')
      if (res.status === 404 && (reason === 'NO_ACTIVE_DEVICE' || /device/i.test(message)))
        throw new SpotifyError('No active Spotify device. Open Spotify on this PC (or pick a device) and try again.', 'no_device')
      if (res.status === 403)
        throw new SpotifyError(
          'Spotify refused this request. If your app is in Development Mode, add your account under "Users and Access" in the Spotify Developer Dashboard.',
          'api'
        )
      throw new SpotifyError(`Spotify error: ${message}`, 'api')
    }
    return json
  }

  async loadProfile() {
    try {
      const me = await this.api('GET', '/me')
      this.user = { name: me.display_name ?? me.id, product: me.product ?? 'unknown', image: me.images?.[0]?.url ?? null }
    } catch (e) {
      this.lastError = (e as Error).message
    }
  }

  async playback(): Promise<SpotifyPlayback | null> {
    const p = await this.api('GET', '/me/player?additional_types=episode')
    if (!p) return null
    const item = p.item
    let track: SpotifyTrack | null = null
    if (item) {
      const isEpisode = item.type === 'episode'
      track = {
        id: item.id,
        name: item.name,
        artists: isEpisode ? (item.show?.name ?? '') : (item.artists ?? []).map((a: Json) => a.name).join(', '),
        album: isEpisode ? (item.show?.name ?? '') : (item.album?.name ?? ''),
        image: (isEpisode ? item.images : item.album?.images)?.[0]?.url ?? null,
        durationMs: item.duration_ms,
        uri: item.uri
      }
    }
    return {
      source: 'web',
      isPlaying: !!p.is_playing,
      progressMs: p.progress_ms ?? 0,
      fetchedAt: Date.now(),
      track,
      device: p.device
        ? {
            id: p.device.id,
            name: p.device.name,
            type: p.device.type,
            volume: p.device.volume_percent ?? null,
            supportsVolume: p.device.supports_volume !== false
          }
        : null,
      shuffle: !!p.shuffle_state,
      repeat: p.repeat_state ?? 'off',
      contextUri: p.context?.uri ?? null
    }
  }

  async control(c: { action: string; value?: unknown }) {
    switch (c.action) {
      case 'play':
        await this.api('PUT', '/me/player/play')
        break
      case 'pause':
        await this.api('PUT', '/me/player/pause')
        break
      case 'next':
        await this.api('POST', '/me/player/next')
        break
      case 'previous':
        await this.api('POST', '/me/player/previous')
        break
      case 'seek':
        await this.api('PUT', `/me/player/seek?position_ms=${Number(c.value)}`)
        break
      case 'volume':
        await this.api('PUT', `/me/player/volume?volume_percent=${Number(c.value)}`)
        break
      case 'shuffle':
        await this.api('PUT', `/me/player/shuffle?state=${c.value ? 'true' : 'false'}`)
        break
      case 'repeat':
        await this.api('PUT', `/me/player/repeat?state=${encodeURIComponent(String(c.value))}`)
        break
    }
    // Spotify applies commands asynchronously; give it a beat before reading back.
    await new Promise((r) => setTimeout(r, 350))
    return this.playback()
  }

  async playlists(): Promise<SpotifyPlaylist[]> {
    const out: SpotifyPlaylist[] = []
    let next: string | null = '/me/playlists?limit=50'
    while (next && out.length < 500) {
      const page: Json = await this.api('GET', next)
      for (const p of page?.items ?? []) if (p) out.push(mapPlaylist(p))
      next = page?.next ? String(page.next).replace(API, '') : null
    }
    return out
  }

  async search(query: string): Promise<SpotifyPlaylist[]> {
    const page = await this.api('GET', `/search?type=playlist&limit=20&q=${encodeURIComponent(query)}`)
    return ((page?.playlists?.items ?? []) as Json[]).filter(Boolean).map(mapPlaylist)
  }

  async devices(): Promise<SpotifyDevice[]> {
    const json = await this.api('GET', '/me/player/devices')
    return ((json?.devices ?? []) as Json[]).map((d) => ({ id: d.id, name: d.name, type: d.type, isActive: !!d.is_active }))
  }

  async transfer(deviceId: string) {
    await this.api('PUT', '/me/player', { device_ids: [deviceId], play: false })
  }

  async playContext(uri: string, deviceId: string | null) {
    const q = deviceId ? `?device_id=${encodeURIComponent(deviceId)}` : ''
    await this.api('PUT', `/me/player/play${q}`, { context_uri: uri })
  }

  /** Best-effort: start a playlist on the first available device. */
  async autoplay(uri: string, volume: number | null): Promise<string | null> {
    try {
      let deviceId: string | null = null
      const devices = await this.devices()
      if (!devices.some((d) => d.isActive)) deviceId = devices.find((d) => d.type === 'Computer')?.id ?? devices[0]?.id ?? null
      await this.playContext(uri, deviceId)
      if (volume !== null) await this.api('PUT', `/me/player/volume?volume_percent=${volume}`).catch(() => undefined)
      return null
    } catch (e) {
      return (e as Error).message
    }
  }

  async pause() {
    await this.api('PUT', '/me/player/pause').catch(() => undefined)
  }
}

function mapPlaylist(p: Json): SpotifyPlaylist {
  return {
    id: p.id,
    name: p.name,
    uri: p.uri,
    image: p.images?.[0]?.url ?? null,
    owner: p.owner?.display_name ?? '',
    trackCount: p.tracks?.total ?? p.items?.total ?? null
  }
}

function callbackPage(message: string) {
  const safe = message.replace(/[<>&]/g, '')
  return `<!doctype html><meta charset="utf-8"><title>FocusFlow</title>
<body style="margin:0;height:100vh;display:grid;place-items:center;background:#0B0B0F;color:#F5F5F7;font:16px 'Segoe UI',system-ui,sans-serif">
<div style="text-align:center;padding:40px;border:1px solid #2A2A33;border-radius:24px;background:#141419;max-width:420px">
<div style="width:56px;height:56px;margin:0 auto 16px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#4ade80,#1DB954 60%,#0f6d32)"></div>
<p>${safe}</p></div></body>`
}
