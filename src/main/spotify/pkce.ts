import crypto from 'node:crypto'

export const SPOTIFY_SCOPES = [
  'user-read-private',
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-read-currently-playing',
  'playlist-read-private',
  'playlist-read-collaborative'
]

export function base64url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function createVerifier(): string {
  return base64url(crypto.randomBytes(64))
}

export function challengeFor(verifier: string): string {
  return base64url(crypto.createHash('sha256').update(verifier).digest())
}

export function authorizeUrl(opts: { clientId: string; redirectUri: string; challenge: string; state: string }): string {
  const q = new URLSearchParams({
    client_id: opts.clientId,
    response_type: 'code',
    redirect_uri: opts.redirectUri,
    code_challenge_method: 'S256',
    code_challenge: opts.challenge,
    state: opts.state,
    scope: SPOTIFY_SCOPES.join(' ')
  })
  return `https://accounts.spotify.com/authorize?${q.toString()}`
}

export function redirectUriFor(port: number): string {
  // Spotify requires an explicit loopback IP literal (not "localhost").
  return `http://127.0.0.1:${port}/callback`
}
