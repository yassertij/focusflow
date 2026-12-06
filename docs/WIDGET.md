# Floating widget

A single 60 px icon on the desktop gives access to the focus timer, the Windows volume and Spotify.

## Gestures

| Gesture | Effect |
| --- | --- |
| Click the ring | Open or close the full widget |
| Click the centre | Pause / resume the timer (opens the widget when no session is running) |
| Drag | Move it anywhere, on any screen; the position is saved |
| Right-click | Menu: show/hide, start/pause, mute, volume settings, Spotify controls, app settings, quit |
| Hover (0.35 s) | Tooltip: time left, timer state, volume |
| `Ctrl+Alt+F` (configurable in Settings → Startup & window) | Show / hide the widget |

## Files

| Responsibility | File |
| --- | --- |
| Timer logic (unchanged, shared) | `src/shared/timer.ts`, `src/main/session-engine.ts` (+ `setDuration`) |
| Windows volume (Core Audio, `IAudioEndpointVolume`) | `native/ff-media.cs` → `resources/ff-media.exe`, `src/main/audio.ts` |
| Native helper process (shared) | `src/main/native-helper.ts` |
| Spotify | `src/main/spotify/client.ts` (Web API), `src/main/media-session.ts` (local Spotify app via Windows) |
| Widget window (native resize, drag, menu, tooltip, shortcut) | `src/main/widget.ts` |
| Compact icon | `src/renderer/src/widget/CompactIcon.tsx`, `ProgressRing.tsx` |
| Expanded widget | `src/renderer/src/widget/ExpandedWidget.tsx`, `TimerSection.tsx`, `AudioSection.tsx`, `SpotifySection.tsx` |
| Widget shell + transition | `src/renderer/src/widget/WidgetApp.tsx`, `useWidgetData.ts` |
| Preferences | `Settings.widgetMode / widgetShowSpotify / widgetShortcut / miniPosition / floatingTimer` (`src/shared/types.ts`, `src/main/repos/settings.ts`) |

No new npm dependency. The only native piece is `ff-media.exe`. It's compiled by `npm run build:native` with the .NET Framework C# compiler that ships with Windows, so no SDK is needed.

## How the two modes work

- **Compact:** the native window really is **76 × 76 px** (the 60 px icon plus a glow margin). Nothing else exists, so no invisible area blocks clicks.
- **Expanding:** the main process resizes the window first. The window is transparent, so nothing visible jumps. The content is then revealed by a circle growing out of the icon (`clip-path`, 240 ms).
- **Collapsing:** the circle shrinks back onto the icon, then the window returns to 76 × 76 at the **same saved position**.
- **Placement:** the widget opens from the icon's corner, towards the right and down when there's room, otherwise the other way. It's always kept inside the work area of the icon's screen. When screens change (unplugged, DPI change), it moves back on screen.
- **Drag:** handled by the main process from the cursor position, in DIP, so it's correct with mixed-DPI monitors. A press without movement counts as a click. Moves caused by FocusFlow itself are never saved as the user's position.
- **Window type:** always on top at the `floating` level, hidden from the taskbar, never takes focus when shown.

## Volume

The widget changes the **Windows master volume of the default output device**, the same as the taskbar slider, through Core Audio `IAudioEndpointVolume`. The device is looked up again on every call, so switching between speakers and headphones just works. While you drag the slider, only the latest value is sent. Raising the volume above 0 also unmutes. Mute uses `SetMute`. The ⌄ button opens presets (0–100 %) and the Windows sound settings (`ms-settings:sound`).

## Test

```bash
npm test
```

Runs `tests/media-session.integration.test.ts`: real playback read, and a real volume round trip (the volume is written back to its current value, so nothing changes audibly).

Window behaviour, checked automatically against the real window:

```bash
npm run build
```

```powershell
$env:FOCUSFLOW_USERDATA="$env:TEMP\ff-widget"; $env:FOCUSFLOW_CAPTURE="$env:TEMP\ff-widget-shots"; $env:FOCUSFLOW_CAPTURE_WIDGET="1"; npx electron .
```

This writes `widget-results.json` (compact/expanded bounds, 25 reduce/expand cycles with the distinct bounds seen, timer progress while compact, volume) plus PNGs of the compact icon, the tooltip and the expanded widget. It uses a throwaway data folder.

### Manual checklist

- [ ] The icon is visible after launch. Hover shows the time, state and volume.
- [ ] A click on the ring opens the widget from the icon. ⤡ collapses it back to the same place.
- [ ] A click in the centre of the icon pauses and resumes. The ring dims while paused.
- [ ] Dragging the icon moves it. Restart FocusFlow: it reopens at the same spot.
- [ ] Right-click menu: every entry works, including Quit, which asks to pause a running session.
- [ ] Volume slider: the Windows volume flyout follows. Mute: the taskbar speaker shows muted.
- [ ] Spotify: play/pause, previous and next control the Spotify app. With Spotify closed, the widget shows "Spotify n'est pas en lecture" and an *Ouvrir Spotify* button.
- [ ] Set a session to 25 min, then change it to 45 min while it runs: the time left grows by 20 min.
- [ ] Reset asks for a second click within 3 s.
- [ ] The shortcut (Ctrl+Alt+F by default) shows and hides the widget. Change it in Settings and it works immediately.
- [ ] Move the icon to the bottom-right corner, then expand: the widget opens up and to the left, fully on screen.
