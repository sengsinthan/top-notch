# Top Notch

A Dynamic Island–style music controller for Windows 10/11. A small black pill
floats at the top centre of the screen, shows whatever is playing (Spotify,
browsers, Media Player and any other app that publishes Windows media
sessions) and expands into a compact player with artwork, progress and
transport controls.

<p align="center">
  <img src="doc/screenshots/hero.png" alt="The expanded notch at the top of the screen: artwork, title and artist, synced lyrics, a progress bar and playback controls" width="100%">
</p>

Built with Tauri 2, Rust, React 19, TypeScript, Tailwind CSS v4, Framer Motion
and Zustand.

## Download

Get **TopNotch-Setup-x.y.z.exe** from the
[latest release](https://github.com/sengsinthan/top-notch/releases/latest) and
run it (Windows 10 or 11, 64-bit). Prefer not to install? The
**TopNotch-x.y.z-win-x64.zip** next to it holds `TopNotch\TopNotch.exe`, ready
to run. The installer isn't code-signed yet, so on first install Windows
SmartScreen may say "Windows protected your PC": choose **More info → Run
anyway**. After that, Top Notch tells you when a new version is ready and
installs it in one click.

The portable copy doesn't update itself. When a new version is ready, Settings
→ General → **Download** opens its page: download the new zip and replace the
old file. (In versions up to 1.11.1 that button says **Update** and installs the
regular version next to the portable one.)

## A closer look

**Black, Glass or Light**, with an accent colour taken from the song's artwork
or one you pick.

<p align="center">
  <img src="doc/screenshots/theme-black.png" alt="The expanded player in the Black theme" width="32%">
  <img src="doc/screenshots/theme-glass.png" alt="The expanded player in the Glass theme: the desktop shows through the pill" width="32%">
  <img src="doc/screenshots/theme-light.png" alt="The expanded player in the Light theme" width="32%">
</p>

**Pop-ups when something changes**: a new song, plugging in the charger, Caps
Lock, a muted microphone, and more. Shown here in the Island style, floating
just below the top of the screen.

<p align="center">
  <img src="doc/screenshots/popups.png" alt="Four pop-ups: the new song with its artwork, Charging 64%, Caps Lock on, and Microphone muted" width="100%">
</p>

**A file shelf**: drop files on the notch, drag them out wherever you need
them later.

<p align="center">
  <img src="doc/screenshots/shelf.png" alt="The file shelf holding a folder, a photo, a PDF, an audio file and a presentation, with Drag all and Clear buttons" width="70%">
</p>

**Settings** in five short tabs, including shortcuts that work from any app.

<p align="center">
  <img src="doc/screenshots/settings-general.png" alt="Settings, General tab: style, display, theme, accent colour and launch at startup" width="32%">
  <img src="doc/screenshots/settings-behaviour.png" alt="Settings, Behaviour tab in the Light theme: expand on hover, collapse when the pointer leaves, hide when nothing is playing, hide over maximised windows, pause when headphones disconnect, pause during calls, and automatic update checks" width="32%">
  <img src="doc/screenshots/settings-shortcuts.png" alt="Settings, Shortcuts tab: a key combination for each action, such as Ctrl Alt Space for play and pause" width="32%">
</p>

## Using it

| Action | How |
| --- | --- |
| Expand / collapse | Click the pill, or focus it and press Enter. Esc collapses. Clicking anywhere else collapses. |
| Play / pause | Play button, or Space / K while the notch is focused |
| Previous / next | Buttons. Where the player doesn't support one, as with many videos and podcasts, it skips 10 seconds back or forward instead (or is disabled, if the player can't do that either) |
| Seek | Click or drag the progress bar; ←/→ seek 5 s when it is focused |
| Waveform | The bars follow the player's real loudness, rippling out from the middle on each beat. They adjust to each track's loudness; if the player's audio can't be found they show a simple animation |
| Shuffle / repeat | Either side of the playback buttons in the expanded notch (shuffle left, repeat right); white with a dot when on. Repeat cycles off → all → this track. Shown only when the player supports them |
| Lyrics | Lyrics from [LRCLIB](https://lrclib.net) appear under the track in the expanded notch, the line being sung and the next one. Click them to see the whole song: it follows along, the mouse wheel scrolls it, and clicking a line plays from there. Esc or the speech-bubble button (bottom right) closes it. That button also shows or hides the two lines, and is dimmed when no lyrics were found. For some songs there are only lyrics without times: the button opens those too, to scroll by hand. Settings → Players → *Lyrics in the collapsed notch* shows the current line in the pill instead of the title. Settings → Players → *Lyrics* turns lookups off (only the title and artist are sent, see [Privacy](#privacy)) |
| Players | Settings → Players lists every app that is playing or has played before (most recent 12), under the lyrics settings. Turn one off to leave it out of the notch entirely: it is never shown, followed or controlled, and the notch follows another player instead. *Forget* removes a closed player from the list |
| Switch player | When several apps are playing, click the player name (bottom left) to cycle through them; after the last one it returns to following Windows' current session |
| Open the player | Click the artwork in the expanded notch to bring the player's window to the front. In a browser, that's the window, not the tab |
| Pausing by itself | When the headphones you're using disconnect (cable, USB or Bluetooth), the music pauses instead of playing on through the speakers. It can also pause during calls: while an app uses the microphone, playing on two seconds after it stops. That is off at first, as some apps use the microphone all the time. Both are in Settings → Behaviour |
| Volume | Scroll over the notch (or ↑ / ↓ when it has focus) to change the player's own volume, not the system volume. Browser web apps share the browser's volume, as in the Windows mixer |
| Keyboard shortcuts | Work from any app: Ctrl+Alt+Space play/pause, Ctrl+Alt+← / → previous / next, Ctrl+Alt+↑ / ↓ player volume, Ctrl+Alt+N open / close the notch, Ctrl+Alt+M mute / unmute the microphone. Change any of them in Settings → Shortcuts: click one and press the new keys (Ctrl, Alt or Win with a key; Esc cancels, Backspace clears). If another app already uses one, Settings says which |
| Sleep timer | The z z button in the expanded player: each click picks 15, 30 or 60 minutes, the end of this song, then off. The time left shows on the button and the collapsed notch; the player's volume fades out over the last 8 seconds, then it pauses and the volume goes back to where it was |
| System volume | When the Windows volume or mute changes (volume keys, the taskbar flyout, another app), the notch shows the new level for a moment. Settings → Alerts → System volume |
| Microphone | Ctrl+Alt+M (Settings → Shortcuts) mutes or unmutes every microphone at once, so the one a call app picked is covered too, and the notch says "Microphone muted" or "Microphone on". Muting from elsewhere (a mic key, Windows Settings) shows as well. While an app is using a muted microphone, a red crossed-out microphone stays on the notch: a reminder you're muted in a call. Muted while nothing listens shows nothing |
| Microphone and camera in use | A dot at the end of the notch while an app uses the microphone (orange) or the camera (green); hover over it to see which apps. When an app starts using one, the notch says so for a moment ("Microsoft Teams is using the camera"). Settings → Alerts → Microphone and camera turns the dot, the red microphone and these pop-ups off. The camera comes from a record Windows keeps, which some recent Windows builds (Insider build 26300) no longer write: there the camera never shows as in use |
| Caps Lock / Num Lock | Turning either on or off shows it in the notch for a moment. Settings → Alerts → Caps Lock and Num Lock |
| Battery | On a laptop, the notch shows plugging in ("Charging · 64%"), unplugging, low battery (20%, amber), very low battery (10%, red) and "Fully charged". Each shows once until the situation changes; nothing is shown at startup. Settings → Alerts → Battery and charging (only on PCs with a battery) |
| Do Not Disturb | Settings → Alerts → Do Not Disturb: *Off*, *Windows* (whenever Windows' own Do Not Disturb is on) or *Hours* (daily quiet hours, which may run past midnight). While it's on, the notch shows no pop-ups (new song, system volume, microphone and camera, Caps Lock / Num Lock, battery; the mute shortcut still says what it did); low and very low battery still show. A small moon on the collapsed notch shows it's on; the player itself works as usual |
| File shelf | Drag files or folders from Explorer (or anywhere) onto the notch: it opens as a shelf and keeps them there, across restarts, until you need them. Drag a file off the shelf into any folder, email, chat or browser (*Drag all* takes every file at once); like dragging from Explorer, that moves it within a drive and copies it to another. Double-click opens a file, right-click shows it in its folder, × takes it off the shelf (the file itself is kept), *Clear* empties it. The shelf holds references, not copies: files moved or deleted elsewhere drop off, while files on a drive that isn't connected stay for when it's back. While it holds files, a tray icon shows on the collapsed notch and a shelf button (with the count) in the expanded one. Settings → Behaviour → File shelf turns it off: dropped files are then ignored, and the ones already on it are kept for when it's back on |
| Track changes | While collapsed, the notch briefly grows to show the new song (hover keeps it open, click expands) |
| Full screen | The notch moves out of the way while a full-screen app (video, game, slideshow) is in front on its monitor, and comes back afterwards without taking focus |
| Maximised windows | Settings → Behaviour → *Hide over maximised windows* (off at first): the notch slides away while it would cover the top of a window, where title bars, tabs and search boxes are. That is usually a maximised window, or one snapped to a side. To see it, rest the pointer at the top of the screen, in the middle, for a moment; it goes again when you move away. The shortcut (Ctrl+Alt+N) and the tray icon bring it back too, and pop-ups (a new song, the volume) still show for a moment |
| Multiple monitors | Settings → Display (click to cycle): *Main display*, *Follow mouse* (the notch moves to whichever monitor the pointer rests on), or a specific monitor. If a chosen monitor is unplugged, the notch uses the main display until it is back |
| Themes | Settings → General → **Theme**: **Black** (the default), **Glass** (see-through: the desktop shows through the pill) or **Light**. **Accent** colours the progress bar, waveform, volume bar and every control that is on (switches, shuffle and repeat, lyrics, the sleep timer): **Artwork** (taken from the song playing, and shown in its swatch), **None** (the theme's own colour), or blue, purple, pink, red, orange or green. Each is tuned to read on both dark and light |
| Widgets | Clicking the notch opens it with its widgets below each other: the music, the battery (on a laptop) and those of plugins. One is open, with its controls below it; the others are a row each, with their main control. Click a row to open it. The music is open first while it plays; otherwise a plugin's that is in the middle of something, such as a running timer |
| Widgets, buttons and icons | Tray icon → Customise…, or Settings → General → *Customise*, then *Arrange*: drag the expanded notch's widgets and buttons (file shelf, lyrics) and the collapsed notch's icons (sleep timer, file shelf, Do Not Disturb) into the order you like, and switch off the ones you don't want. The expanded notch's buttons can also be dragged right where they are. From the keyboard, the up and down arrows move the one in focus |
| Plugins | In the same window, under *Plugins*: install a plugin from a zip or a folder, after seeing what it asks to do. Each has a switch, its own settings, and permissions you can take back. A plugin can have a widget of its own in the open notch, show pop-ups, a button and an icon, and control playback; it runs in a sandbox without access to your files or the internet, and one that hangs is stopped. Some bring a program of their own, for what a sandbox can't do (*System monitor* in `sdk/examples` shows processor and memory use): that program can do anything you can on your PC, so Top Notch says so before installing it, and you can take that permission back. Plugins aren't checked by Top Notch, so only install such a one if you trust its maker. To make one, see [sdk/README.md](sdk/README.md) |
| Settings | Gear button, or tray icon → Settings…, in five tabs: **General** (style, display and, for the island, distance from top; theme and accent; launch at startup), **Behaviour** (expand on hover, collapse when pointer leaves, hide when nothing is playing or over maximised windows, the file shelf, pause when headphones disconnect or during calls, automatic update checks), **Players** (lyrics, and show or hide each app), **Alerts** (new song, system volume, microphone and camera, lock keys, battery, Do Not Disturb) and **Shortcuts** (turn them on or off, change any of them, and see any another app already uses) |
| Hide / quit | Tray icon (left click toggles the notch), or Settings → General → Hide notch / Quit |
| Updates | Top Notch checks GitHub for a new version at startup, every 6 hours and when Settings opens (a failed check is retried after 5 minutes; each check is written to the log in `%LOCALAPPDATA%\com.topnotch.player\logs`) (Settings → Behaviour turns this off). When one is ready, a blue dot appears on the gear; Settings → General → **Update** downloads it, checks its signature, installs it and restarts Top Notch. Afterwards, Settings → General shows **Updated to v…** once, with a link to what's new |

## Privacy

Top Notch has no account, no analytics and no ads. It connects to two services:

- **LRCLIB** (lyrics): while *Lyrics* is on, which is the default, the title and
  artist of what is playing are sent to [lrclib.net](https://lrclib.net). That
  includes videos playing in a browser. Turn it off in Settings → Players →
  *Lyrics*, or turn off a single player there.
- **GitHub** (updates): checks for and downloads new versions. Settings →
  Behaviour turns the automatic checks off.

Plugins can't connect to anything. One with the permission sees what is playing,
and what it saves stays on your PC.

Settings, the file shelf's list and the log stay on your PC. The log is in
`%LOCALAPPDATA%\com.topnotch.player\logs`. Versions up to 1.11.1 wrote the names
of apps that used the microphone or camera to it, so look through an older log
before sharing it.

## Development

Prerequisites: Node.js, pnpm, Rust 1.92 or newer (MSVC toolchain), Visual Studio C++ build
tools with the Windows SDK, and WebView2 (preinstalled on Windows 11).

```sh
pnpm install
pnpm app:dev        # run the desktop app with hot reload
pnpm dev            # UI only in a browser, using a dev-only mock player
pnpm test           # frontend unit tests (Vitest)
pnpm test:rust      # Rust unit tests
pnpm test:sandbox   # hostile and broken plugins in the real sandbox, in Microsoft Edge
pnpm typecheck
pnpm app:build      # signed release build + NSIS installer (needs the signing key, see RELEASING.md)
pnpm release        # build, sign, package and publish a release (see RELEASING.md)
pnpm app:deploy     # all of a release: checks, notes, version, tag, push, and pnpm release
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

To see which apps the notch thinks are using the microphone and camera,
once a second for 10 seconds:

```sh
cd src-tauri && cargo run --example privacy_probe 10
```

## Releasing

See **[RELEASING.md](RELEASING.md)**: a step-by-step checklist, the signing key
rules, and what to do when something goes wrong. In short: set the version,
commit and tag, then `pnpm release -Notes <notes.md> -Summary "…" -Publish`.

## Architecture

```
src/                         React UI
  components/notch/
    NotchWindow.tsx          orchestrator: view switching, hover, keyboard, scroll-to-volume
    CompactView / ExpandedView / IdleView / PeekView / SettingsView / ShelfView
                             the pill's states (PeekView = short banner on track change)
    WidgetStack.tsx          the expanded notch: its widgets, one open and a row for each of the others
    WidgetFrame.tsx          an open widget: what it shows, below it its controls, and the gear
    MusicWidget, PluginWidget  the player's (ExpandedView or IdleView), and the plugins', drawn from what they send
    VolumeHud.tsx            volume display while scrolling over the notch, and the features' pop-ups
    PrivacyIndicator.tsx     microphone/camera dot and the muted microphone
    Lyrics.tsx               lyrics panel (expanded) and its button
    FullLyrics.tsx           the whole song's lyrics: follows along, click a line to play from there
    AlbumArtwork, TrackInformation, PlaybackControls, ProgressBar, Marquee, Waveform, icons
    layout.ts                pill sizes, window size, hit-test rectangle, spring settings
  features/                  parts that plug into the notch from the list in index.ts (systemVolume, micCamera,
                             lockKeys, battery, shelf, arrange, plugins); types.ts says what each can bring: events,
                             pop-up, view, widget, button, icon, switch in Settings. items.tsx: the buttons and
                             icons, widgets.tsx: the widgets, both as the user arranged them
  plugins/                   plugins made by others: host (which run, and what they are told), runner (one plugin in a
                             worker in a sandboxed frame), api.js (the `topNotch` it gets), messages (checks all it sends)
  components/plugins/        the Customise window: plugins and Arrange (the same page, opened with #plugins). It never
                             saves the notch's settings itself: it sends changes to the notch (arrangeService)
  hooks/                     useMediaSession (event wiring), usePlayback (live position), useAutoUpdate,
                             useArtworkColor (artwork hue for the accent), useTrackPeek (show song on track change),
                             useGlobalHotkeys (system-wide shortcuts),
                             useSystemStatus (Do Not Disturb, whether there is a battery),
                             usePrivacy (microphone mute, apps using the microphone and camera),
                             useSleepTimer (fade out and pause),
                             useAutoPause (pause when headphones disconnect and during calls),
                             useTuckedAway (out of the way of maximised windows),
                             useLyrics (lookup on track change, current line),
                             usePlayers (ignored players to Rust, remembered players),
                             useShelf (shelf items from Rust, opening the shelf while files are dragged over)
  stores/                    mediaStore (media state, optimistic commands),
                             uiStore (view + persisted settings), volumeStore (per-app volume),
                             systemVolumeStore (system volume display), updateStore (update state),
                             lyricsStore (lyrics for the current track),
                             systemStatusStore (battery alert, Do Not Disturb),
                             privacyStore (microphone mute, mic/camera in use, what the pill shows),
                             shelfStore (shelf items, files being dragged over or out)
  services/                  mediaService (Tauri commands/events), windowService (native window),
                             mockMedia (dev-only mock player for `pnpm dev`)
  utils/                     formatTime, timeline (position extrapolation), lyrics (LRC parsing),
                             autoPause (when to pause, and to play on after a call)
public/                      plugin-sandbox: the page in a plugin's frame, with no network
tests/                       that sandbox, tested with a hostile plugin
sdk/                         for people who make plugins: guide, types, template, examples
src-tauri/examples/          media_probe, volume_probe, privacy_probe (diagnostics, see above)
src-tauri/src/
  media/session.rs           GSMTC worker thread: discovery, subscriptions, state building, ignored players
  media/controls.rs          play / pause / toggle / next / previous / seek
  media/models.rs            serialisable state shared with the UI
  media/volume.rs            per-app volume (Core Audio sessions matched to the player)
  media/player_window.rs     finds the player's window and brings it to the front
  media/meter.rs             the player's loudness, for the waveform
  window.rs                  top-centre placement, click-through hit-testing, display-change handling,
                             the pointer resting at the top of the screen
  visibility.rs              when the notch is shown: user hide, full-screen detection, windows it would cover the top of
  hotkeys.rs                 system-wide shortcuts (bindings from the UI), forwarded to it
  system_volume.rs           default output device volume/mute and microphone mute watcher (Core Audio callbacks),
                             mute / unmute every microphone, headphones disconnecting
  privacy.rs                 apps using the microphone (recording sessions, read once a second) and camera (registry, watched)
  lock_keys.rs               Caps Lock / Num Lock watcher
  gate.rs                    lets a watcher sleep while its setting is off
  process.rs                 the program a process runs (shared by volume.rs, player_window.rs and privacy.rs)
  release_notes.rs           opens a version's release page; tells a portable copy from an installed one
  system_status.rs           battery alerts and Windows' Do Not Disturb (read once a second)
  lyrics.rs                  LRCLIB lookup: title clean-up, best match by duration, in-memory cache
  shelf.rs                   file shelf: dropped paths (saved in shelf.json), shell icons/thumbnails, open / show in folder,
                             drag out with the shell's drag and drop (SHDoDragDrop)
  plugins.rs                 plugins: checking and installing packages, permissions, settings (plugins.json), their window
  plugin_program.rs          a plugin's own program: runs beside the app in a Windows job, so it can't outlive it;
                             they exchange lines of JSON
  lib.rs                     Tauri plugins, tray, commands, shutdown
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
* Windows can lose a change that a player makes just as its session appears. So
  half a second later its state is compared with what a newly opened manager
  says, and if they differ, the worker connects again.
* Artwork is read once per track, base64-encoded and sent separately
  (`media://artwork`) so state updates stay small.
* All async WinRT calls have a 3 s timeout so a hung player can't freeze the
  worker. A command that had to wait longer than 4 s for its turn is dropped,
  so a late click never surprises. Missing metadata and unsupported controls are
  reported as such and the matching buttons are disabled.
* If the session manager stops working, the worker notices at its next refresh
  (at most a minute later) and connects again.
* Event handlers are unregistered when sessions change and on exit.

### Shortcuts and system volume

Global shortcuts are registered with `tauri-plugin-global-shortcut`. The UI owns
the bindings (saved with the settings, written like `Ctrl+Alt+KeyN`) and sends
them with `set_hotkeys`, which registers them and reports any another app holds.
Rust only emits which action was pressed (`notch://hotkey`) and the UI carries it
out, exactly like its own buttons. The open/close shortcut also reveals a notch
hidden from the tray or by a full-screen app. While a new shortcut is being
recorded in Settings, the global ones are unregistered so pressing one doesn't
run it.

The system volume is watched through Core Audio callbacks
(`IAudioEndpointVolumeCallback` on the default output device, and
`IMMNotificationClient` to follow a change of default device), so nothing is
polled. Only changes to the rounded percentage or mute state are sent
(`system://volume`); balance-only changes and a new device's starting level are
not shown.

When the default output changes, the watcher also looks at the device that was
in use until then. If that one is now unplugged or gone, rather than switched
away from, it sends `system://output-lost` and the UI pauses the player. Two
kinds of device don't count, as they also go for other reasons: monitors (when
they sleep) and the PC's built-in speakers (after sleep, or while headphones are
plugged in), which are the ones whose container ID is the PC's own. What a
device calls itself is no guide: USB headphones often say they are speakers.

### Volume

The media session only names the app (its AppUserModelID); the volume lives
on its Core Audio sessions. A session matches when its identifier contains the
app ID, or its process is named after it (`Spotify.exe`, `MSEdge`,
`…!Spotify`). Otherwise the app's window is looked up by its app ID and its
process name is used, which covers web apps installed from a browser. Players
that are paused often have no audio session at all: the notch then says
"No audio from …".

### Opening the player

Clicking the artwork looks for the player's windows by app ID or process name,
as above, and prefers one with the song in its title: a browser has several.
Windows allows bringing it to the front because the notch was just clicked. If
there is no window (closed to the tray), the app is started again through its
Start menu entry (`shell:AppsFolder\<app ID>`) or its program, and an app that
is already running then shows itself.

### Microphone and camera

The mute shortcut sets the mute on every active recording device
(`IAudioEndpointVolume`), so it covers the microphone a call app picked even
when that isn't Windows' default. The default microphone's mute is watched
with a Core Audio callback (like the system volume), so a mute from anywhere
updates the notch; its level changes (call apps adjust it all the time) are
ignored.

Which apps are using the microphone comes from Core Audio too: an app
recording has a session on the recording device that is active while it
records. Those sessions are read once a second (the list of recording devices
only again when a device changes, as that is the slow part); the app's name is
its program's description ("Zoom Meetings"), else its file name.

Windows has no public API for who is using the camera. The notch reads the
record Windows keeps for its own privacy settings (`ConsentStore\webcam` in
the registry: a stop time of 0 means in use), watched for changes. Insider
build 26300 stopped updating that record (for every app and capability), so
there the camera dot never appears. The microphone's record in the same place
stopped too, which is why the microphone doesn't use it.

While *Microphone and camera* (Settings → Alerts) and *Pause during calls*
(Settings → Behaviour) are both off, neither is read: the watcher sleeps until
one of them is turned on. The Caps Lock and Num Lock watcher does the same for
its setting.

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

With *Hide over maximised windows*, the same watcher looks for windows whose
upper edge is behind the collapsed pill. They have to be visible, resizable or
maximised (the desktop and most overlays aren't), and not cloaked, as windows on
other virtual desktops are. It doesn't matter which one is in front: whatever
covers the top of a window there has its own there too. The UI slides the pill
up and drops its content, so nothing in it keeps working out of sight. The
cursor watcher calls it back once the pointer has stayed at the top of the
screen for 300 ms without a click, as a browser's tabs are up there too.

### Window behaviour

The native window has one fixed size (large enough for the biggest state) and
never moves or resizes while the pill animates — resizing a transparent
WebView2 window mid-animation makes its content jump for a frame. The UI
reports the pill's rectangle to Rust, and a cursor watcher (~30 Hz, or 4 Hz
while the notch is hidden, `GetCursorPos`) makes the window click-through whenever the pointer is outside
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

## Licence

[MIT](LICENSE)
