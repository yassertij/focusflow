# Graph Report - focusflow  (2026-10-31)

## Corpus Check
- 89 files · ~58,960 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 5 file(s) not represented in the graph (top: .example 1, (none) 1, .exe 1)

## Summary
- 958 nodes · 2976 edges · 47 communities (39 shown, 8 thin omitted)
- Extraction: 95% EXTRACTED · 5% INFERRED · 0% AMBIGUOUS · INFERRED: 148 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- React UI Screens
- Spotify Web API Client
- Native Media & Audio Helper
- Settings & Widget Contracts
- Data Model & Timer Docs
- Widget Window Controller
- Main Process Bootstrap
- IPC Handlers
- Installer Packaging Config
- Session Engine
- App Discovery & Rules
- Media Session & Volume
- Windows Process Scanner
- DB Migrations
- Main TS Config
- SQLite Database Core
- Renderer TS Config
- Widget Design Docs
- Architecture Docs
- Task & Project Repos
- Dev Dependencies
- Blocker Unit Tests
- Session Repository
- Task Queries
- Session Records
- Runtime Dependencies
- Blocker Integration Tests
- Blocker Engine Core
- Timer Math
- Package Manifest
- npm Scripts
- Native Build Script
- Profile Repository
- Feature Overview Docs
- Spotify Auth & Media Docs
- System Audio Service
- Album Cover Lookup
- App Repository
- Build Tooling
- Network & Privacy Docs
- Icon & Branding
- Icon Generator
- Widget Component Docs
- Root TS Config
- TypeScript Dependency
- Storage Docs
- CSS Type Shim

## God Nodes (most connected - your core abstractions)
1. `cx` - 65 edges
2. `call()` - 58 edges
3. `boot()` - 49 edges
4. `useStore()` - 47 edges
5. `Button` - 37 edges
6. `SessionEngine` - 35 edges
7. `WidgetController` - 33 edges
8. `useAction()` - 33 edges
9. `Db` - 32 edges
10. `SpotifyClient` - 27 edges

## Surprising Connections (you probably didn't know these)
- `Missing Album Cover Lookup (iTunes, Deezer)` --semantically_similar_to--> `iTunes / Deezer Cover Search`  [INFERRED] [semantically similar]
  README.md → docs/NETWORK.md
- `No Account, Analytics or Telemetry` --semantically_similar_to--> `Never-sent Local Data`  [INFERRED] [semantically similar]
  README.md → docs/NETWORK.md
- `Timer Logic (shared/timer.ts, session-engine.ts)` --implements--> `Focus Timer`  [INFERRED]
  docs/WIDGET.md → README.md
- `Media Keys (keybd_event via PowerShell)` --conceptually_related_to--> `Spotify Integration`  [INFERRED]
  docs/ARCHITECTURE.md → README.md
- `FakeSource` --implements--> `ProcessSource`  [EXTRACTED]
  tests/blocking.test.ts → src/main/blocker/engine.ts

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Electron three-layer process model (main, preload, renderer, shared)** — docs_architecture_main_process, docs_architecture_preload, docs_architecture_renderer, docs_architecture_shared_module, docs_architecture_ipc_contract [EXTRACTED 1.00]
- **App blocking enforcement pipeline** — src_main_blocker_engine, docs_blocking_evaluation_order, docs_blocking_protected_processes, docs_architecture_cim_process_scanner, docs_architecture_taskkill_enforcer, docs_blocking_blocking_modes [INFERRED 0.85]
- **Spotify PKCE Login Flow** — readme_oauth_pkce, docs_network_spotify_authorize, docs_network_local_callback, docs_network_spotify_token_endpoint, readme_dpapi_token_encryption [INFERRED 0.85]
- **Session persistence and crash recovery** — src_main_session_engine, docs_architecture_heartbeat, docs_architecture_focus_sessions_table, docs_recovery_heartbeat_freeze, docs_recovery_recovery_policy, docs_architecture_timer_model [INFERRED 0.85]
- **Native Media Helper Stack** — native_ff_media, readme_ff_media_exe, src_main_native_helper, src_main_audio, src_main_media_session [INFERRED 0.85]
- **Widget Compact/Expand Cycle** — docs_widget_compact_mode, docs_widget_expand_collapse_transition, docs_widget_placement, src_main_widget, docs_widget_widget_app [EXTRACTED 1.00]

## Communities (47 total, 8 thin omitted)

### Community 0 - "React UI Screens"
Cohesion: 0.06
Nodes (152): framer-motion, lucide-react, react, App(), ScreenBoundary, SCREENS, Cover(), MiniPlayer() (+144 more)

### Community 1 - "Spotify Web API Client"
Cohesion: 0.08
Nodes (23): callbackPage(), Json, mapPlaylist(), SpotifyClient, SpotifyError, authorizeUrl(), base64url(), challengeFor() (+15 more)

### Community 2 - "Native Media & Audio Helper"
Cohesion: 0.07
Nodes (9): CoreAudio, FfMedia, IAudioEndpointVolume, IMMDevice, IMMDeviceEnumerator, MMDeviceEnumerator, ff-media.exe native helper, Local Spotify App Fallback (+1 more)

### Community 3 - "Settings & Widget Contracts"
Cohesion: 0.08
Nodes (36): IpcHooks, DEFAULT_SETTINGS, DEFAULT_SPOTIFY, WidgetDeps, Store, blockingMode, ChannelOutput, channels (+28 more)

### Community 4 - "Data Model & Timer Docs"
Cohesion: 0.07
Nodes (30): Database Schema, distraction_events table, focus_profiles table, focus_sessions table, Session Heartbeat (state_json every 10 s), IPC Contract (shared/ipc.ts zod schemas), powerMonitor suspend/resume, Preload Bridge (window.focusflow) (+22 more)

### Community 5 - "Widget Window Controller"
Cohesion: 0.14
Nodes (7): captureWidget(), runCapture(), seed(), wait(), WidgetController, WidgetMode, WidgetState

### Community 6 - "Main Process Bootstrap"
Cohesion: 0.15
Nodes (26): electron, applySettings(), boot(), clearData(), createTray(), createWindow(), hardenSessions(), migrateOnly (+18 more)

### Community 7 - "IPC Handlers"
Cohesion: 0.16
Nodes (23): iconFor(), describeZod(), EXTERNAL_LINKS, Handler, HandlerMap, isTrustedSender(), registerIpc(), Window (+15 more)

### Community 8 - "Installer Packaging Config"
Cohesion: 0.07
Nodes (28): appId, copyright, directories, buildResources, output, extraResources, from, to (+20 more)

### Community 9 - "Session Engine"
Cohesion: 0.26
Nodes (3): BlockEvent, SessionEngine, SessionSnapshot

### Community 10 - "App Discovery & Rules"
Cohesion: 0.17
Nodes (21): discoverApps(), iconCache, resolveSquirrel(), startMenuRoots(), walk(), AppRow, ProfileInput, ProfileRow (+13 more)

### Community 11 - "Media Session & Volume"
Cohesion: 0.14
Nodes (8): Windows Master Volume (Core Audio IAudioEndpointVolume), MediaSession, NowReply, toDataUrl(), HelperReply, NativeHelper, SpotifyPlayback, exe

### Community 12 - "Windows Process Scanner"
Cohesion: 0.20
Nodes (9): ProcessSource, CimProcessSource, createProcessSource(), encode(), MEDIA_KEYS, parseTasklistCsv(), sendMediaKey(), TasklistProcessSource (+1 more)

### Community 13 - "DB Migrations"
Cohesion: 0.20
Nodes (10): Param, Row, DEFAULT_NOTIFY, migrations, SettingsRepo, SpotifySettingsRepo, Services, Notifier (+2 more)

### Community 14 - "Main TS Config"
Cohesion: 0.11
Nodes (17): compilerOptions, esModuleInterop, isolatedModules, lib, module, moduleResolution, noEmit, noImplicitOverride (+9 more)

### Community 16 - "Renderer TS Config"
Cohesion: 0.12
Nodes (16): compilerOptions, esModuleInterop, isolatedModules, jsx, lib, module, moduleResolution, noEmit (+8 more)

### Community 17 - "Widget Design Docs"
Cohesion: 0.16
Nodes (12): Widget Capture Test Mode (FOCUSFLOW_CAPTURE_WIDGET), Floating Widget Doc, Widget Gestures, Widget Manual Checklist, Widget Placement and Work-area Clamping, Widget Shortcut Ctrl+Alt+F, Widget Settings Preferences, Always-on-top Floating Non-focus Window (+4 more)

### Community 18 - "Architecture Docs"
Cohesion: 0.15
Nodes (12): Architecture, CIM Process Scanner (long-lived powershell, tasklist fallback), db/ (sql.js, atomic save, migrations), Electron Main Process, spotify/ (PKCE auth, token store, Web API client), tests/blocking.test.ts and windows-blocker.integration.test.ts, Blocking Manual Test Checklist, BlockerConfig (+4 more)

### Community 19 - "Task & Project Repos"
Cohesion: 0.18
Nodes (9): zod@^4.6.7, zod, ProjectRepo, TaskInput, TaskRow, taskInput, Project, TaskPriority (+1 more)

### Community 20 - "Dev Dependencies"
Cohesion: 0.13
Nodes (15): devDependencies, electron@^45.2.1, electron-builder@^26.18.0, tailwindcss@^4.3.3, @types/node@^26.6.6, @types/react@^19.3.0, @types/react-dom@^19.3.0, @types/sql.js@^1.4.11 (+7 more)

### Community 21 - "Blocker Unit Tests"
Cohesion: 0.17
Nodes (8): Enforcer, code, discord, FakeEnforcer, FakeSource, rules(), setup(), steam

### Community 22 - "Session Repository"
Cohesion: 0.22
Nodes (3): SessionRepo, ActiveSession, DistractionEvent

### Community 23 - "Task Queries"
Cohesion: 0.29
Nodes (4): norm(), TaskRepo, toTask(), Task

### Community 24 - "Session Records"
Cohesion: 0.24
Nodes (7): SessionRow, toRecord(), MusicHooks, StartOptions, FocusSessionRecord, Phase, SessionOutcome

### Community 25 - "Runtime Dependencies"
Cohesion: 0.17
Nodes (12): dependencies, clsx@^2.1.1, framer-motion@^14.9.0, lucide-react@^1.66.0, react@^19.3.1, react-dom@^19.3.1, recharts@^3.10.1, sql.js@^1.15.2 (+4 more)

### Community 26 - "Blocker Integration Tests"
Cohesion: 0.17
Nodes (5): vitest, TaskkillEnforcer, children, dir, dummy

### Community 28 - "Timer Math"
Cohesion: 0.32
Nodes (10): applySleep(), creditedMs(), elapsedMs(), finish(), isExpired(), pause(), recoverTimer(), remainingMs() (+2 more)

### Community 29 - "Package Manifest"
Cohesion: 0.18
Nodes (10): author, description, vite@^8.3.5, license, main, name, private, productName (+2 more)

### Community 30 - "npm Scripts"
Cohesion: 0.18
Nodes (11): scripts, build, build:native, db:migrate, dev, dist, dist:dir, start (+3 more)

### Community 31 - "Native Build Script"
Cohesion: 0.18
Nodes (9): csc, { execFileSync }, fs, fw, out, path, refs, root (+1 more)

### Community 33 - "Feature Overview Docs"
Cohesion: 0.27
Nodes (10): App Blocking, Blocking Modes (Off/Warn/Soft/Strict), Focus Timer, FocusFlow, NSIS Per-user Installer, Process Monitoring (PowerShell/CIM, taskkill), Profiles, Statistics (+2 more)

### Community 34 - "Spotify Auth & Media Docs"
Cohesion: 0.22
Nodes (7): Media Keys (keybd_event via PowerShell), iTunes / Deezer Cover Search, Local 127.0.0.1 OAuth Callback, accounts.spotify.com/authorize, accounts.spotify.com/api/token, Missing Album Cover Lookup (iTunes, Deezer), Spotify Integration

### Community 36 - "Album Cover Lookup"
Cohesion: 0.36
Nodes (7): DeezerResult, getJson(), ItunesResult, lookupCover(), norm(), plausible(), toDataUrl()

### Community 37 - "App Repository"
Cohesion: 0.33
Nodes (4): AppRepo, toApp(), EngineDeps, AppEntry

### Community 38 - "Build Tooling"
Cohesion: 0.25
Nodes (7): shared, electron-vite@^6.0.0, @tailwindcss/vite@^4.3.3, @vitejs/plugin-react@^6.1.2, electron-vite, @tailwindcss/vite, @vitejs/plugin-react

### Community 39 - "Network & Privacy Docs"
Cohesion: 0.33
Nodes (3): Network Requests Policy, Spotify Image CDN, Spotify Web API (api.spotify.com)

### Community 40 - "Icon & Branding"
Cohesion: 0.33
Nodes (7): Green-on-Dark Brand Palette, FocusFlow App Icon / Logo, Open Progress Ring Motif, Tray Icon (tray.png, 32px), Green Focus Ring / Target Motif, FocusFlow Tray Icon (32px), Windows System Tray Menu

### Community 41 - "Icon Generator"
Cohesion: 0.29
Nodes (4): { app, BrowserWindow, nativeImage }, fs, out, path

### Community 42 - "Widget Component Docs"
Cohesion: 0.50
Nodes (4): CompactIcon / ProgressRing, ExpandedWidget (Timer/Audio/Spotify sections), Timer Logic (shared/timer.ts, session-engine.ts), WidgetApp / useWidgetData

## Ambiguous Edges - Review These
- `FocusFlow App Icon / Logo` → `Green Focus Ring / Target Motif`  [AMBIGUOUS]
  resources/tray.png · relation: conceptually_related_to

## Knowledge Gaps
- **25 isolated node(s):** `Blocking Modes (Off/Warn/Soft/Strict)`, `Windows Integration (tray, notifications, startup)`, `sql.js (SQLite as WebAssembly)`, `Process Monitoring (PowerShell/CIM, taskkill)`, `Atomic SQLite Storage and Backups` (+20 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 245 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **8 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Windows Master Volume (Core Audio IAudioEndpointVolume)` connect `Media Session & Volume` to `Widget Design Docs`, `Native Media & Audio Helper`?**
  _High betweenness centrality (0.087) - this node is a cross-community bridge._
- **Are the 16 inferred relationships involving `boot()` (e.g. with `main/index.ts` and `.current()`) actually correct?**
  _`boot()` has 16 INFERRED edges - model-reasoned connections that need verification._
- **What connects `Blocking Modes (Off/Warn/Soft/Strict)`, `Windows Integration (tray, notifications, startup)`, `sql.js (SQLite as WebAssembly)` to the rest of the system?**
  _25 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `React UI Screens` be split into smaller, more focused modules?**
  _Cohesion score 0.060465668804941794 - nodes in this community are weakly interconnected._
- **Why does `WidgetController` connect `Widget Window Controller` to `Widget Design Docs`, `Settings & Widget Contracts`, `Main Process Bootstrap`, `IPC Handlers`?**
  _High betweenness centrality (0.043) - this node is a cross-community bridge._
- **Should `Spotify Web API Client` be split into smaller, more focused modules?**
  _Cohesion score 0.07894736842105263 - nodes in this community are weakly interconnected._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `FocusFlow App Icon / Logo` and `Green Focus Ring / Target Motif`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._