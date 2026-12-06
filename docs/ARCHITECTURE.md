# Architecture

```
┌───────────────────────── Electron main process (Node) ─────────────────────────┐
│ index.ts            app lifecycle · window · tray · notifications · power events │
│ ipc-handlers.ts     one handler per channel, payloads validated with zod          │
│ session-engine.ts   the single active session: timer, persistence, transitions    │
│ blocker/engine.ts   pure blocking engine (rules + time)  ← testable in isolation  │
│ blocker/windows.ts  CIM/tasklist process scanners, taskkill enforcer, media keys  │
│ blocker/discovery.ts Start-menu app discovery, file icons                         │
│ spotify/            PKCE auth (loopback), DPAPI token store, Web API client      │
│ repos/              SQL repositories (tasks, projects, profiles, apps, sessions…) │
│ db/                 sql.js database, atomic save, backups, migrations              │
└──────────────▲───────────────────────────────────────────────────────┬─────────┘
               │ invoke(channel, payload) → {ok,data}|{ok:false,error}   │ events
┌──────────────┴──────── preload (sandboxed, contextIsolation) ─────────▼─────────┐
│ window.focusflow = { invoke, on }  — whitelist from shared/ipc-names.ts          │
└──────────────▲───────────────────────────────────────────────────────┬─────────┘
┌──────────────┴──────── renderer: React + Tailwind + Framer Motion + Recharts ────┐
│ lib/store.tsx (settings, session snapshot, toasts) · lib/playback.tsx (Spotify) │
│ screens/* · components/*                                                         │
└──────────────────────────────────────────────────────────────────────────────────┘
shared/  types · ipc contract · timer math · blocking rules · stats · i18n (used by all)
```

## Timer model

`shared/timer.ts` is pure. A timer is `{plannedMs, accumulatedMs, runStartedAt, excludedMs, status}`:

- elapsed = `accumulatedMs + (now − runStartedAt)` while running, capped at `plannedMs`.
- Pause folds the live segment into `accumulatedMs`. Resume sets a new `runStartedAt`.
- Sleep: with `pause`, the timer freezes at the moment of suspend. With `continue`, the countdown keeps its wall-clock end, but the slept span is added to `excludedMs` and never credited.
- Credited focus = elapsed − excluded.

The main process ticks every 500 ms only to detect expiry. The UI computes its own display from the same timestamps. The full active session is stored in `focus_sessions.state_json`, with a heartbeat every 10 s and on every transition.

## Database (SQLite via sql.js, `PRAGMA user_version` migrations)

| Table | Purpose |
| --- | --- |
| `projects` | id, name, color |
| `tasks` | title, description, status, priority, estimated_min, actual_ms (derived), deadline, planned_for, project_id → projects (SET NULL) |
| `tags`, `task_tags` | many-to-many tags (CASCADE) |
| `focus_profiles` | durations, playlist, notifications_json, blocking_mode, recovery_policy, allow_spotify |
| `applications` | managed executables (name, exe_name, exe_path, category) |
| `allowed_applications`, `blocked_applications` | profile ↔ application (CASCADE both ways) |
| `focus_sessions` | phase, outcome (`active`/`completed`/`interrupted`/`abandoned`), planned_ms, focus_ms, started/ended, task & profile (snapshot names kept), state_json, last_heartbeat |
| `distraction_events` | session_id, app, action (`warned`/`closed`/`force_closed`/`failed`/`override`), detail, time |
| `user_settings`, `spotify_settings` | key → JSON value, re-validated on every read |

Timestamps are UTC epoch milliseconds. They're converted to local time only for display and for statistics bucketing (done in JS so "today" follows the PC's time zone). Indexes cover status, deadline, completion time, session start, task and outcome. Multi-row writes run in transactions.

`tasks.actual_ms` is always recomputed as `SUM(focus_ms)` of the task's finished focus sessions. `finalize()` only updates rows still `active`. Together these make double counting impossible.

## IPC contract

The channels and their zod input schemas are in `shared/ipc.ts`, and the output types are in `ChannelOutput`. The preload whitelist (`shared/ipc-names.ts`) is checked against the schemas by `tests/ipc-spotify.test.ts`. The main process also rejects senders that aren't the app's own page. Push events: `session:changed`, `session:summary`, `blocker:changed`, `blocker:blocked`, `spotify:changed`, `settings:changed`, `nav`, `app:error`.

## Windows integration

| Need | Mechanism | Privileges |
| --- | --- | --- |
| List processes with paths | one long-lived `powershell.exe` answering `Get-CimInstance Win32_Process` requests over stdin; falls back to `tasklist /fo csv` | user |
| Close an app | `taskkill /PID …` (WM_CLOSE), then `taskkill /T /F` | user (cannot close elevated apps) |
| Discover apps | Start-menu `.lnk` targets via `shell.readShortcutLink` (Squirrel `Update.exe --processStart` resolved) | user |
| Media keys | `keybd_event` VK_MEDIA_* through PowerShell `Add-Type` | user |
| Tokens | Electron `safeStorage` → DPAPI | user |
| Startup | `app.setLoginItemSettings` (HKCU Run) | user |
| Notifications | Electron `Notification` (AppUserModelID `com.focusflow.app`) | user |
| Sleep | `powerMonitor` suspend / resume | user |
