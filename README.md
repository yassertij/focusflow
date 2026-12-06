# FocusFlow

A Windows 10/11 desktop app for deep work: a precise focus timer, task manager, configurable app blocking, Spotify controls and productivity statistics. Everything is stored locally.

![FocusFlow](resources/icon.png)

## Features

| Area | What works |
| --- | --- |
| **Focus timer** | Pomodoro 25 / Short Focus 45 / Deep Work 60 / Extended 90 / custom (1–240 min). Short and long breaks, long break after *N* sessions, auto transitions. Timestamp-based: exact while minimized, under load, and across restarts. Pause / resume / stop (confirmed) / restart (confirmed). Sleep policy: pause, or keep counting down without crediting sleep. |
| **Tasks** | Create / edit / delete / archive. Priority, description, deadline, estimate, project, tags, statuses (To Do, In Progress, Completed, Archived). Today / Priority / Overdue / Completed views and remaining workload. Actual time is derived from recorded sessions, so it can never be double counted. |
| **App blocking** | Discovers installed apps from the Start menu, or add any `.exe`. Per-profile allow / block lists. Modes: Off, Warn, Soft (polite close, then forced close after a grace period, relaunch detection), Strict (immediate forced close, 1 s rescans). Protected-process list, emergency override (button or **Ctrl+Alt+Shift+O**), distraction log. See [docs/BLOCKING.md](docs/BLOCKING.md). |
| **Spotify** | OAuth Authorization Code + PKCE, tokens encrypted with Windows DPAPI. Now playing, progress, seek, play/pause, next/previous, volume, shuffle, repeat, devices, your playlists, mood-based playlist search, default playlist per profile, autoplay on focus start. Free accounts get media-key control of the Spotify app. |
| **Profiles** | Programming, Studying, Writing, Office Work and Custom built-ins, plus your own: create / edit / duplicate / delete, each with durations, playlist, notifications, blocking strength and recovery policy. |
| **Statistics** | Today / week / month: focus time (completed only), interrupted time, sessions, completion rate, average length, tasks completed, productive hours, daily trend, distractions. Table view and CSV export. |
| **Floating widget** | One 60 px always-on-top icon with the timer progress ring. Click to open the full widget: timer (start / pause / resume / reset, session length), **real Windows volume and mute** (Core Audio) and Spotify (cover, title, previous / play / next). It collapses back to a really resized 76 × 76 window. Right-click menu, hover tooltip, drag to move, remembered position, shortcut `Ctrl+Alt+F` (configurable). See [docs/WIDGET.md](docs/WIDGET.md). |
| **Windows** | Native title bar controls, tray menu (open / start / pause / resume / stop / remaining time / exit), native notifications, launch at startup, start minimized, minimize-to-tray, safe exit confirmation. |

## Requirements

- Windows 10 or 11 (x64)
- For development: Node.js 20+ (tested with Node 24) and npm

The packaged app needs nothing else. No native modules are compiled: SQLite runs as WebAssembly (`sql.js`), and process monitoring uses Windows' built-in PowerShell/CIM and `taskkill`.

## Getting started (development)

```bash
npm install
```

npm 11 blocks dependency install scripts by default. Allow Electron to download its binary once:

```bash
npm approve-scripts electron
```

```bash
node node_modules/electron/install.js
```

```bash
npm run dev
```

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run with hot reload |
| `npm run build` | Compile main, preload and renderer into `out/` |
| `npm start` | Run the compiled build |
| `npm test` | Unit and integration tests (Vitest) |
| `npm run typecheck` | Strict TypeScript check of all processes |
| `npm run db:migrate` | Create the database / apply migrations, print the schema version, exit |
| `npm run dist` | Build the NSIS installer into `release/` |
| `npx electron scripts/make-icons.cjs` | Regenerate `resources/icon.ico`, `icon.png`, `tray.png` |

To develop against throwaway data, set `FOCUSFLOW_USERDATA` (see [.env.example](.env.example)).

## Installing

Run `npm run dist`, then `release/FocusFlow-Setup-1.0.0.exe`. It's a per-user install (no admin) with a choice of folder, plus Start menu and desktop shortcuts. Uninstalling keeps your data in `%APPDATA%\FocusFlow`. Delete that folder to remove it.

The installer is not code-signed, so Windows SmartScreen may warn on first run. Choose **More info → Run anyway**, or sign the build with your certificate (`CSC_LINK` / `CSC_KEY_PASSWORD`, see electron-builder docs).

## Spotify setup

1. Open the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and create an app with **Web API** enabled.
2. Add the Redirect URI `http://127.0.0.1:8888/callback` (the port is configurable in Settings → Spotify).
3. In Development Mode, add the Spotify accounts that will use it under **Users and Access**.
4. In FocusFlow → Spotify, paste the **Client ID**, Save, then **Connect Spotify**. You sign in on spotify.com in your browser.

**No login needed for "now playing":** FocusFlow reads the title, artist, album, cover and play state of the Spotify desktop app from Windows' media session, via `resources/ff-media.exe` (built from `native/ff-media.cs` by `npm run build:native`). Play/pause and next/previous work the same way, on Spotify Free too. If Spotify publishes no cover for a track, FocusFlow can look it up by artist and title (iTunes, then Deezer). You can turn that off in Settings.

**Spotify's 2026 rule:** a Client ID in Development Mode only works if the account that **created** the app has Premium. Otherwise Spotify answers `403 Active premium subscription required for the owner of the app` and FocusFlow falls back to the local app automatically.

There is no client secret, and FocusFlow never sees your password. Remote playback control (play, skip, volume, shuffle, repeat, starting playlists, switching devices) is a **Spotify Premium** feature. On Free accounts FocusFlow shows what's playing and sends Windows media keys to the Spotify desktop app instead. Some Spotify-curated playlists aren't available to third-party apps.

## Data, privacy and security

- Data: `%APPDATA%\FocusFlow\focusflow.db` (SQLite). It's written atomically (temp file + rename) shortly after each change and on exit. Backups go to `backups\`: automatically before schema migrations and before clearing data, or manually from Settings. The 10 newest are kept.
- No account, no analytics, no telemetry. Task contents never leave the PC. Network requests are listed in [docs/NETWORK.md](docs/NETWORK.md).
- Electron hardening: `contextIsolation`, `sandbox`, no `nodeIntegration`, strict CSP, navigation and new windows blocked, all permission requests denied. The preload exposes only `invoke(channel)` and `on(event)` for whitelisted names, and every payload is validated with zod in the main process.
- Spotify tokens are encrypted with Electron `safeStorage` (DPAPI, per Windows user) in `spotify-token.bin`, never in the database.

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/BLOCKING.md](docs/BLOCKING.md) · [docs/RECOVERY.md](docs/RECOVERY.md).

## Keyboard

| Keys | Action |
| --- | --- |
| Ctrl+1 … Ctrl+8 | Switch page |
| Ctrl+N | Start a focus session |
| Space (Focus Mode) | Start / pause / resume |
| Ctrl+Alt+Shift+O | Emergency override (global, even when hidden) |
| Esc | Close dialog |

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `Electron failed to install correctly` | Run `npm approve-scripts electron`, then `node node_modules/electron/install.js`. |
| "Process monitoring unavailable" | FocusFlow needs `powershell.exe` (CIM) or `tasklist.exe`. Check that they aren't blocked by policy. Sessions still work without blocking. |
| A blocked app is not closed | It probably runs as administrator: Windows doesn't let a normal app close elevated processes. The activity log shows "Could not close". Run the app non-elevated, or see OS-level enforcement in docs/BLOCKING.md. |
| Spotify: "Port 8888 is in use" | Change the redirect port in Settings → Spotify and update the Redirect URI in your Spotify app to match. |
| Spotify: 403 / "refused this request" | Add your account under Users and Access in the Spotify dashboard (Development Mode). |
| Spotify: "No active device" | Open Spotify on this PC and play anything once, or pick a device on the Spotify page. |
| "Database unavailable" banner | The file is locked or corrupt. FocusFlow runs in memory so you aren't blocked. Close other copies, or restore a file from `backups\` (rename it to `focusflow.db`) and restart. |
| "A setting was reset" banner | A stored value failed validation and fell back to its default. Review it in Settings. |
| No notifications | Windows Settings → System → Notifications → FocusFlow must be on, and Focus Assist off. Also check FocusFlow's own toggles. |
| Need to quit during a session | Tray → Exit FocusFlow. It pauses the session and lifts all restrictions. |
