import { afterEach, describe, expect, it, vi } from 'vitest'
import { channels } from '@shared/ipc'
import { CHANNEL_NAMES } from '@shared/ipc-names'
import { challengeFor, redirectUriFor, authorizeUrl } from '../src/main/spotify/pkce'
import { SpotifyClient } from '../src/main/spotify/client'
import type { SpotifyTokens, TokenStore } from '../src/main/spotify/tokens'
import { DEFAULT_SPOTIFY } from '../src/main/repos/settings'

describe('IPC contract', () => {
  it('preload whitelist matches the validated channel list', () => {
    expect([...CHANNEL_NAMES].sort()).toEqual(Object.keys(channels).sort())
  })

  it('rejects malformed payloads', () => {
    expect(channels['tasks:create'].safeParse({ title: '' }).success).toBe(false)
    expect(channels['tasks:create'].safeParse({ title: 'ok', priority: 'mega' }).success).toBe(false)
    expect(channels['session:start'].safeParse({ taskId: null, minutes: 0, profileId: null, music: false }).success).toBe(false)
    expect(channels['session:stop'].safeParse({ confirmed: false }).success).toBe(false)
    expect(channels['data:clear'].safeParse({ confirmation: 'yes' }).success).toBe(false)
    expect(channels['settings:update'].safeParse({ accent: 'red' }).success).toBe(false)
    expect(channels['spotify:openApp'].safeParse({ uri: 'javascript:alert(1)' }).success).toBe(false)
    expect(channels['settings:update'].safeParse({ defaultFocusMin: 50 }).success).toBe(true)
  })
})

describe('Spotify PKCE', () => {
  it('computes the RFC 7636 S256 challenge', () => {
    expect(challengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')
  })

  it('uses a loopback IP redirect and never a client secret', () => {
    expect(redirectUriFor(8888)).toBe('http://127.0.0.1:8888/callback')
    const url = new URL(authorizeUrl({ clientId: 'abc', redirectUri: redirectUriFor(8888), challenge: 'c', state: 's' }))
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.has('client_secret')).toBe(false)
  })
})

class MemTokens {
  t: SpotifyTokens | null = null
  load() {
    return this.t
  }
  save(t: SpotifyTokens) {
    this.t = t
  }
  clear() {
    this.t = null
  }
}

function client(tokens: MemTokens, clientId = 'abc') {
  return new SpotifyClient(tokens as unknown as TokenStore, () => ({ ...DEFAULT_SPOTIFY, clientId }), async () => undefined)
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

describe('Spotify auth state', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('reports configured/connected state', () => {
    const tokens = new MemTokens()
    expect(client(tokens, '').status()).toMatchObject({ configured: false, connected: false })
    expect(client(tokens).status()).toMatchObject({ configured: true, connected: false })
    tokens.t = { accessToken: 'a', refreshToken: 'r', expiresAt: Date.now() + 3_600_000, scope: '' }
    expect(client(tokens).status()).toMatchObject({ configured: true, connected: true })
  })

  it('refreshes an expired access token before calling the API', async () => {
    const tokens = new MemTokens()
    tokens.t = { accessToken: 'old', refreshToken: 'r1', expiresAt: Date.now() - 1, scope: '' }
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/api/token')) {
        expect(String(init?.body)).toContain('grant_type=refresh_token')
        return json(200, { access_token: 'new', expires_in: 3600, refresh_token: 'r2' })
      }
      expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer new')
      return new Response(null, { status: 204 })
    })
    vi.stubGlobal('fetch', fetchMock)
    expect(await client(tokens).playback()).toBeNull()
    expect(tokens.t).toMatchObject({ accessToken: 'new', refreshToken: 'r2' })
  })

  it('disconnects cleanly when the refresh token is revoked', async () => {
    const tokens = new MemTokens()
    tokens.t = { accessToken: 'old', refreshToken: 'dead', expiresAt: 0, scope: '' }
    vi.stubGlobal('fetch', vi.fn(async () => json(400, { error: 'invalid_grant', error_description: 'Refresh token revoked' })))
    const c = client(tokens)
    await expect(c.playback()).rejects.toThrow(/authentication failed/)
    expect(c.status()).toMatchObject({ connected: false, error: expect.stringMatching(/expired/) })
  })

  it('explains Premium-only and no-device errors', async () => {
    const tokens = new MemTokens()
    tokens.t = { accessToken: 'a', refreshToken: 'r', expiresAt: Date.now() + 3_600_000, scope: '' }
    vi.stubGlobal('fetch', vi.fn(async () => json(403, { error: { status: 403, message: 'Player command failed: Premium required', reason: 'PREMIUM_REQUIRED' } })))
    await expect(client(tokens).control({ action: 'play' })).rejects.toMatchObject({ code: 'premium_required' })
    vi.stubGlobal('fetch', vi.fn(async () => json(404, { error: { status: 404, message: 'Player command failed: No active device found', reason: 'NO_ACTIVE_DEVICE' } })))
    await expect(client(tokens).control({ action: 'play' })).rejects.toMatchObject({ code: 'no_device' })
  })
})
