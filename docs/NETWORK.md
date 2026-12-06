# Network requests

FocusFlow works fully offline. It makes network requests only for features you explicitly enable.

| When | Destination | Purpose | Data sent |
| --- | --- | --- | --- |
| You click **Connect Spotify** | `accounts.spotify.com/authorize` (opened in your browser) | Spotify login | Client ID, PKCE challenge, scopes, state |
| Login completes | `127.0.0.1:<port>/callback` (local, temporary) | Receive the authorization code | — |
| Login completes / token refresh | `accounts.spotify.com/api/token` | Exchange code / refresh token (PKCE, no secret) | Client ID, code + verifier, or refresh token |
| Spotify connected and the window visible (every 4 s), or a control used | `api.spotify.com/v1/me`, `/me/player*`, `/me/playlists`, `/search?type=playlist` | Show and control playback, list playlists | Access token, control parameters, search text you type or a mood keyword |
| Spotify plays a track whose cover it doesn't publish to Windows, and "Find missing album covers online" is on (Settings → Spotify, on by default) | `itunes.apple.com/search`, then `api.deezer.com/search`, then their image CDNs | Find the album cover. Once per track, cached in memory | Artist and track title only |
| Album or playlist art shown | `i.scdn.co` / `*.spotifycdn.com` | Images | — |
| You click a help link | `developer.spotify.com`, `spotify.com`, `learn.microsoft.com` (in your browser) | Documentation | — |

Never sent anywhere: tasks, projects, session history, statistics, app lists, distraction logs or settings. There is no telemetry, crash reporting or auto-update service. The renderer's Content-Security-Policy allows no outbound connections. All Spotify calls happen in the main process (`src/main/spotify/client.ts`).
