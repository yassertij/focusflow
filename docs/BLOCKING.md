# Application blocking

## What FocusFlow does (no admin rights)

During a **running focus session** whose profile mode isn't Off, the engine (`src/main/blocker/engine.ts`) scans processes every 2 s (1 s in Strict) and evaluates each one in this order:

1. FocusFlow's own processes → allowed.
2. **Protected processes** (`shared/blocking-rules.ts`) → always allowed. These include csrss, winlogon, lsass, services, svchost, explorer, dwm, Task Manager, Defender (MsMpEng, SecurityHealth*), Windows Update, consent/LogonUI, accessibility tools, shells, and more. Profiles can't even store these.
3. Profile **allow list** → allowed. The allow list wins over the block list.
4. Spotify when "Always allow Spotify" is on → allowed.
5. Profile **block list**, matched by full path, or by exe name when no path is available → violation.

| Mode | On violation |
| --- | --- |
| Warn | Log + notification. Nothing is closed. |
| Soft | `taskkill /PID` (polite WM_CLOSE). If the app is still running after 6 s, `taskkill /T /F`. A relaunch after it was gone is logged as a relaunch attempt and closed again. |
| Strict | `taskkill /T /F` immediately; 1 s rescans. |

Notifications are throttled to one every 20 s, and log entries to one per app per 15 s, except relaunches and failures. If an app can't be closed (typically it runs elevated), that is logged once as **Could not close** and FocusFlow stops retrying it.

### Always reversible

- Pausing or stopping a session, or entering a break, stops enforcement immediately.
- **Emergency override** lifts restrictions for N minutes (Settings) without ending the session. It's available from Focus Mode and the global shortcut **Ctrl+Alt+Shift+O**, and it is logged.
- Exiting FocusFlow (tray → Exit) pauses the session and stops enforcement.
- Enforcement lives only inside the FocusFlow process. A crash or kill ends it instantly. Nothing is written to the registry or to policies, so nothing can stay active by accident.
- FocusFlow never disables or modifies Defender, Windows Update, Task Manager, UAC, shutdown, or any security setting. There are no drivers, services, or hidden persistence.

### Limits

- A blocked app can run for up to one scan interval (1–2 s) before it's closed.
- Elevated (administrator) processes can't be closed by a standard-user app.
- Store/UWP apps hosted by `ApplicationFrameHost.exe` are matched by their own executable name when Windows reports one.
- Anyone can end FocusFlow in Task Manager. That is by design: the goal is support, not lockout.

## Stronger, OS-level enforcement (optional, manual)

To stop an app from **starting at all**, use Windows policy. It requires administrator rights and persists independently of FocusFlow, so FocusFlow never applies it automatically.

| Option | Editions | Notes |
| --- | --- | --- |
| **AppLocker** | Windows 10/11 Enterprise, Education (and Pro for the policy engine, with caveats) | Rules per path, publisher or hash. Needs the *Application Identity* service. |
| **App Control for Business (WDAC)** | All editions on Windows 11 22H2+ via policy files | Kernel-enforced allow-listing. Powerful and easy to lock yourself out with; test in audit mode first. |
| Microsoft Family Safety | Child accounts | App and game limits managed from family.microsoft.com |

### Safe AppLocker recipe (block one game during work hours)

1. Run `secpol.msc` as administrator → Application Control Policies → AppLocker → **Executable Rules** → *Create Default Rules* first. This keeps Windows and Program Files usable.
2. Add a **Deny** rule for the specific executable path or publisher, for example `C:\Program Files (x86)\Steam\steam.exe`.
3. Set Executable rules to **Audit only** first. Check *Event Viewer → Applications and Services Logs → Microsoft → Windows → AppLocker*.
4. Switch to **Enforce rules**, then start and auto-start the **Application Identity** service (`sc config AppIDSvc start= auto` from an elevated prompt).
5. To undo: delete the rule, or set enforcement to *Not configured*, and run `gpupdate /force`.

If your edition doesn't support AppLocker enforcement, use FocusFlow's Strict mode, which needs no admin rights. A standard (non-admin) Windows account for focused work also helps.

## Manual test checklist

Use harmless apps you own (for example a copy of `ping.exe` renamed `ff-dummy.exe`, Calculator, or Steam). **Never test with Windows system processes.**

- [ ] Applications → *Scan installed apps* lists Start-menu apps with icons. *Select likely distractions* only preselects games, chat and entertainment.
- [ ] *Add .exe manually* accepts a normal `.exe`, and refuses `C:\Windows\explorer.exe` with a "protected" message.
- [ ] Profiles: set an app to **Block**, save. *Test now* lists it while it's running and closes nothing.
- [ ] Warn mode: start a session and launch the app. A notification and toast appear, an Activity entry is added, and the app stays open.
- [ ] Soft mode: the app gets a close request. If it's still open after ~6 s it is force-closed. Relaunching shows "Relaunch attempt blocked".
- [ ] Strict mode: the app closes within ~1 s of launch.
- [ ] Allow list wins: the same app set to **Allow** is never closed.
- [ ] Pause the session, launch the app: it stays open. Resume: it's closed again.
- [ ] Emergency override (button and Ctrl+Alt+Shift+O): the app stays open for N minutes, the override is logged, and enforcement then resumes.
- [ ] Break phase: no app is closed.
- [ ] Tray → Exit during a session: the app can be launched freely after exit.
- [ ] End FocusFlow in Task Manager: blocked apps can be launched immediately (nothing lingers).
- [ ] An app started *as administrator* shows "Could not close" once and isn't retried.
- [ ] Task Manager, Explorer, Settings and Defender stay usable throughout.

The automated counterparts are in `tests/blocking.test.ts` (engine logic) and `tests/windows-blocker.integration.test.ts` (real CIM scan + taskkill against the dummy process).
