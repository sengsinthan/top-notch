# Top Notch

A Dynamic Island–style music controller for Windows 10/11. A small black pill
floats at the top centre of the screen, shows whatever is playing (Spotify,
browsers, Media Player and any other app that publishes Windows media
sessions) and expands into a compact player with artwork, progress and
transport controls.

Built with Tauri 2, Rust, React 19, TypeScript, Tailwind CSS v4, Framer Motion
and Zustand.

## Using it

| Action | How |
| --- | --- |
| Expand / collapse | Click the pill, or focus it and press Enter. Esc collapses. Clicking anywhere else collapses. |
| Play / pause | Play button, or Space / K while the notch is focused |
| Previous / next | Buttons (disabled when the player doesn't support them) |
| Seek | Click or drag the progress bar; ←/→ seek 5 s when it is focused |
| Switch player | When several apps are playing, click the player name (bottom left) to cycle through them; after the last one it returns to following Windows' current session |
| Volume | Scroll over the notch (or ↑ / ↓ when it has focus) to change the player's own volume, not the system volume. Browser web apps share the browser's volume, as in the Windows mixer |
| Keyboard shortcuts | Work from any app: Ctrl+Alt+Space play/pause, Ctrl+Alt+← / → previous / next, Ctrl+Alt+↑ / ↓ player volume, Ctrl+Alt+N open / close the notch. Settings → Keyboard shortcuts turns them off; if another app already uses one, Settings says which |
| System volume | When the Windows volume or mute changes (volume keys, the taskbar flyout, another app), the notch shows the new level for a moment. Settings → Show system volume changes |
| Track changes | While collapsed, the notch briefly grows to show the new song (hover keeps it open, click expands) |
| Full screen | The notch moves out of the way while a full-screen app (video, game, slideshow) is in front on its monitor, and comes back afterwards without taking focus |
| Multiple monitors | Settings → Display (click to cycle): *Main display*, *Follow mouse* (the notch moves to whichever monitor the pointer rests on), or a specific monitor. If a chosen monitor is unplugged, the notch uses the main display until it is back |
| Settings | Gear button, or tray icon → Settings…, in four tabs: **General** (style, display, distance from top, artwork tint, launch at startup), **Behaviour** (expand on hover, collapse when pointer leaves, hide when nothing is playing), **Alerts** (new song, system volume) and **Shortcuts** (turn them on or off, the full list, and any another app already uses) |
| Hide / quit | Tray icon (left click toggles the notch), or Settings → General → Hide notch / Quit |
| Updates | Top Notch checks GitHub for a new version at startup and once a day (Settings → Behaviour turns this off). When one is ready, a blue dot appears on the gear; Settings → General → **Update** downloads it, checks its signature, installs it and restarts Top Notch |

## Development

Prerequisites: Node.js, pnpm, Rust (MSVC toolchain), Visual Studio C++ build
tools with the Windows SDK, and WebView2 (preinstalled on Windows 11).

```sh
pnpm install
pnpm app:dev        # run the desktop app with hot reload
pnpm dev            # UI only in a browser, using a dev-only mock player
pnpm test           # frontend unit tests (Vitest)
pnpm test:rust      # Rust unit tests
pnpm typecheck
pnpm app:build      # signed release build + NSIS installer (needs the signing key, see Releasing)
pnpm release        # build, sign and package a release in release/<version>/ (see Releasing)
```

To see exactly what Windows reports for the current media sessions:

```sh
cd src-tauri && cargo run --example media_probe 5
```

To list the audio sessions (and per-app volumes) the volume control can see,
or read the volume for one media session's app ID:

```sh
cd src-tauri && cargo run --example volume_probe
cd src-tauri && cargo run --example volume_probe "Spotify.exe"
```

## Releasing

Installed copies update themselves from GitHub Releases, so every release must
be signed with the project's updater key (a Tauri signing key, separate from
Windows code signing). The app only installs updates signed with it.

One-time setup, in your own terminal (it asks for a password):

```powershell
pnpm tauri signer generate -w "$env:USERPROFILE\.tauri\top-notch.key"
```

Keep `top-notch.key` and its password in a password manager, with a backup,
and never commit them: if either is lost, installed copies can no longer
update; if they leak, anyone could publish an update. The public key
(`top-notch.key.pub`) goes in `src-tauri/tauri.conf.json` under
`plugins.updater.pubkey`.

For each release:

1. Set the version in `package.json`, `src-tauri/Cargo.toml`,
   `src-tauri/tauri.conf.json` (and `Cargo.lock`, via a build), commit
   "Release x.y.z", tag `vx.y.z` and push both.
2. Write the release notes, then run:

   ```powershell
   pnpm release -Notes notes.md -Summary "One line for the update prompt" -Publish
   ```

   It asks for the key's password, builds, and uploads the installer, the
   portable zip, `SHA256SUMS.txt` and `latest.json`. Installed apps read
   `latest.json` from the latest release, so publishing is what makes the
   update available.

## Architecture

```
src/                         React UI
  components/notch/
    NotchWindow.tsx          orchestrator: view switching, hover, keyboard, scroll-to-volume
    CompactView / ExpandedView / IdleView / PeekView / SettingsView
                             the pill's states (PeekView = short banner on track change)
    VolumeHud.tsx            volume display while scrolling over the notch
    AlbumArtwork, TrackInformation, PlaybackControls, ProgressBar, Marquee, Waveform, icons
    layout.ts                pill sizes, window size, hit-test rectangle, spring settings
  hooks/                     useMediaSession (event wiring), usePlayback (live position), useAutoUpdate,
                             useArtworkColor (tint), useTrackPeek (show song on track change),
                             useGlobalHotkeys (system-wide shortcuts, system volume events)
  stores/                    mediaStore (media state, optimistic commands),
                             uiStore (view + persisted settings), volumeStore (per-app volume),
                             systemVolumeStore (system volume display), updateStore (update state)
  services/                  mediaService (Tauri commands/events), windowService (native window),
                             mockMedia (dev-only mock player for `pnpm dev`)
  utils/                     formatTime, timeline (position extrapolation)
src-tauri/examples/          media_probe, volume_probe (diagnostics, see above)
src-tauri/src/
  media/session.rs           GSMTC worker thread: discovery, subscriptions, state building
  media/controls.rs          play / pause / toggle / next / previous / seek
  media/models.rs            serialisable state shared with the UI
  media/volume.rs            per-app volume (Core Audio sessions matched to the player)
  window.rs                  top-centre placement, click-through hit-testing, display-change handling
  visibility.rs              when the notch is shown: user hide, full-screen detection
  hotkeys.rs                 system-wide shortcuts (Ctrl+Alt+…), forwarded to the UI
  system_volume.rs           default output device volume/mute watcher (Core Audio callbacks)
  lib.rs                     plugins, tray, commands, shutdown
```

### Windows media integration

The backend uses the WinRT `GlobalSystemMediaTransportControlsSessionManager`
API (via the `windows` crate) — the same source the Windows volume flyout uses.

* One dedicated worker thread (multithreaded apartment) owns every WinRT object.
* It subscribes to `SessionsChanged`, `CurrentSessionChanged` and, for every
  session, `MediaPropertiesChanged`, `PlaybackInfoChanged` and
  `TimelinePropertiesChanged`. Handlers only post a message; the worker
  coalesces bursts, rebuilds state once, and emits `media://state` to the UI
  only when something visible changed.
* Playback position is sent as *position + capture time*; the UI extrapolates
  locally, so there is no per-second IPC. A 5 s fallback refresh catches apps
  that don't raise timeline events, and the corrected position is only pushed
  when it drifts by more than 1.5 s.
* Artwork is read once per track, base64-encoded and sent separately
  (`media://artwork`) so state updates stay small.
* All async WinRT calls have a 3 s timeout so a hung player can't freeze the
  worker. Missing metadata and unsupported controls are reported as such and
  the matching buttons are disabled.
* Event handlers are unregistered when sessions change and on exit.

### Shortcuts and system volume

Global shortcuts are registered with `tauri-plugin-global-shortcut`; Rust only
emits which action was pressed (`notch://hotkey`) and the UI carries it out,
exactly like its own buttons. Ctrl+Alt+N also reveals a notch hidden from the
tray or by a full-screen app.

The system volume is watched through Core Audio callbacks
(`IAudioEndpointVolumeCallback` on the default output device, and
`IMMNotificationClient` to follow a change of default device), so nothing is
polled. Only changes to the rounded percentage or mute state are sent
(`system://volume`); balance-only changes and a new device's starting level are
not shown.

### Volume

The media session only names the app (its AppUserModelID); the volume lives
on its Core Audio sessions. A session matches when its identifier contains the
app ID, or its process is named after it (`Spotify.exe`, `MSEdge`,
`…!Spotify`). Otherwise the app's window is looked up by its app ID and its
process name is used, which covers web apps installed from a browser. Players
that are paused often have no audio session at all: the notch then says
"No audio from …".

### Visibility

"Hidden" means parked off-screen with a no-activate `SetWindowPos`, never a
native hide: showing a hidden window again through Tauri activates it (steals
focus), and hiding it behind Tauri's back desyncs its state. A watcher checks
the foreground window ~3 times a second; a window without a title bar that
covers the whole of the notch's monitor (judged by its top-level owner, so
popups over a video count) is treated as full screen. Full-screen apps on
other monitors are ignored.

With *Hide when nothing is playing*, the pill animates away after playback has
been stopped or paused for 30 s (immediately when no player is open) and the
whole window becomes click-through; it returns as soon as playback starts.

### Window behaviour

The native window has one fixed size (large enough for the biggest state) and
never moves or resizes while the pill animates — resizing a transparent
WebView2 window mid-animation makes its content jump for a frame. The UI
reports the pill's rectangle to Rust, and a cursor watcher (~30 Hz,
`GetCursorPos`) makes the window click-through whenever the pointer is outside
it, so the transparent area never blocks the desktop. The same watcher drives
hover (expand on hover, collapse when the pointer leaves), since the webview
can't see the pointer while click-through. The window is centred on its
monitor's work area and scaled by that monitor's DPI; a light background check
(every 2 s) re-centres it after resolution/scaling changes, monitors being
plugged in or out, or anything else moving it, and re-asserts always-on-top.

The monitor is the primary one, a chosen one, or, in *Follow mouse* mode, the
one the pointer has stayed on for 350 ms (checked by the same cursor watcher;
not while a mouse button is held, so a drag never drags the notch along).
Moving between monitors with different scaling triggers a DPI change while the
window moves, so the position is set a second time afterwards.
