# Session recovery

## How state is kept

- The active session (timer timestamps, task, profile, cycle position, override) is stored in `focus_sessions.state_json`. It's saved on every transition and every 10 s while running (`last_heartbeat`).
- The database file is replaced atomically, so a crash never leaves a half-written file.
- App blocking runs only inside the FocusFlow process, so a crash ends it immediately.

## On the next launch

1. FocusFlow finds the `active` session.
2. Time **after the last heartbeat is never credited**: the timer is frozen at the heartbeat.
3. The recovery policy is applied. The profile's policy is used, or the global Settings value if the session had no profile.
   - **pause** (default): the session is restored, paused.
   - **resume**: the session continues from the heartbeat, and blocking re-activates.
   - **end**: the session is saved as *interrupted* with the time up to the heartbeat.
4. If the countdown had already reached zero before the crash, the session is saved as *completed*.
5. A **Session recovered** dialog explains what was kept and offers Resume / Keep paused / End and save. No apps are blocked until you resume.

A normal exit (tray → Exit, or closing the window with "minimize to tray" off) pauses the session first, so the next launch offers to resume it.

## Sleep and hibernate

`powerMonitor` suspend/resume events apply the *Sleep behaviour* setting:

- **Pause the session**: the timer stops at the moment of sleep.
- **Keep the countdown running**: the session still ends at its original time, but the slept minutes are recorded as excluded and never counted as focus.

## Manual recovery

- **The database won't open**: FocusFlow starts on a temporary in-memory database and shows a red banner. Quit FocusFlow, rename `%APPDATA%\FocusFlow\focusflow.db`, copy the newest file from `%APPDATA%\FocusFlow\backups\` to `focusflow.db`, and restart.
- **A session is stuck or unwanted**: open Focus Mode and press Stop, or choose *End and save* in the recovery dialog. History → Delete record removes it from statistics.
- **Reset everything**: Settings → Data → Clear data (a backup is written first), or delete `%APPDATA%\FocusFlow` while FocusFlow is closed.
- **Check the schema**: `npm run db:migrate` (dev) prints the schema version, applying any pending migrations after a backup.
