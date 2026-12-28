# Making a Top Notch plugin

A plugin is a folder with two files: `plugin.json`, which says what it is and what it needs, and `main.js`, which does the work. It can have a widget of its own in the open notch, show pop-ups, a button and a small icon in the collapsed notch, react to the music and the battery, control playback, and run in the background without showing anything.

This is plugin API 1. The number goes up only when a change would break existing plugins; a plugin made for a newer API is refused with a message.

## Try it

1. Copy `template` somewhere and give it your own `id` and `name` in `plugin.json`.
2. Open **Customise…** from the tray icon's menu, go to *Developer* and switch on *Developer mode*.
3. Choose *Load a folder…*, pick your folder and check the permissions.
4. Change `main.js`, then press *Restart* on your plugin. Its log and errors are right there.

`examples/song-popup` runs in the background only. `examples/battery-icon` has an icon and settings. `examples/focus-timer` uses nearly everything: a widget, an icon, pop-ups, settings, saved data and the music.

## plugin.json

| Field | |
|---|---|
| `id` | Yours alone, like `com.example.my-plugin`: lower-case letters, digits, dots and dashes. Don't change it later: settings belong to it |
| `name`, `description`, `author` | Shown to the user (up to 40, 200 and 60 characters) |
| `version` | `1.0.0` |
| `apiVersion` | `1` |
| `minAppVersion` | Optional: the oldest Top Notch it works with |
| `permissions` | What it needs, see below. The user sees the list before installing, and can take each one back |
| `places` | Where it shows something: `"widget"`, `"button"`, `"icon"` |
| `icon` | Optional: an SVG path (what goes in `d="…"`) in a 24 × 24 box, filled in one colour |
| `settings` | Optional, up to 20: Top Notch shows and saves them |

A field that isn't listed here is an error, so a typo doesn't go unnoticed.

### Permissions

| Permission | Allows |
|---|---|
| `media.read` | `on("media")`: song, artist, album, player, and whether it plays |
| `media.control` | `media("toggle")`, `media("next")`, `media("previous")` |
| `battery.read` | `on("battery")`: level and whether it's charging |
| `popup` | `popup(…)` |

Without the permission nothing breaks: events don't come, calls do nothing, and the plugin's log says why.

### Settings

Each has a `key` (letters and digits), a `label`, an optional `hint`, a `type` and a `default`:

```json
{ "key": "loud",  "type": "switch", "label": "Loud",  "default": false }
{ "key": "every", "type": "number", "label": "Every", "default": 5, "min": 1, "max": 60, "step": 1 }
{ "key": "name",  "type": "text",   "label": "Name",  "default": "" }
{ "key": "size",  "type": "choice", "label": "Size",  "default": "s",
  "options": [{ "value": "s", "label": "Small" }, { "value": "l", "label": "Large" }] }
```

Read them from `topNotch.settings`, which always has a value that fits; `on("settings")` tells you when the user changes one.

## main.js

Everything goes through `topNotch`; [`top-notch.d.ts`](top-notch.d.ts) describes all of it, and gives your editor completion.

```js
topNotch.on("media", (media) => {
  if (media?.playing) topNotch.icon({ text: media.player.slice(0, 8) });
  else topNotch.icon(null);
});
```

### A widget

The open notch shows its widgets below each other: the music, the battery and the plugins'. One of them is open, with two parts: what it shows, and below that its controls. The others are a row each, and a click on a row opens it. With the place `"widget"`, your plugin has one, and you say what is in it:

```js
topNotch.widget({
  title: "Tea",
  countdown: { end: Date.now() + 180_000, total: 180_000 },
  controls: [{ id: "stop", icon: "stop", label: "Stop" }],
  active: true,
});
topNotch.on("control", (id) => {
  if (id === "stop") topNotch.widget({ title: "Tea", text: "Stopped" });
});
```

- Each call replaces everything in it. What you leave out isn't shown; without a `title`, it's the plugin's name.
- `countdown` shows the time left and a bar, and Top Notch does the counting: don't send it every second. For anything else there are `text` and `progress` (0 to 1).
- Up to three `controls`, each with an `icon` (`play`, `pause`, `stop`, `next`, `previous`) or a `text` of up to 4 characters. With one or three, the middle one is the main one: it is larger, and stays in the row while another widget is open. A control that keeps its `id` keeps the keyboard's focus.
- `active` means it is in the middle of something: if no music is playing, it is the one that is open when the notch opens.
- The row has the title, the time left or the `text`, and the main control, so put what matters most first.

It is one plain script, so `import` doesn't work. If you use modules or packages, bundle them into one file first (`esbuild --bundle --format=iife`).

## What a plugin can't do

It runs in a sandbox: a worker without a page, a network, files, storage or the clipboard. It can't see other plugins, and it can't draw in the notch itself: it says what to show, and Top Notch shows it.

Top Notch stops a plugin that fails to start, doesn't answer for about 20 seconds, or sends more than 100 messages a second. The user sees why and can restart it.

Limits: `main.js` 1 MB, `plugin.json` 64 KB, saved data 64 KB, a zip 4 MB. Two buttons fit beside the gear, so the user chooses which (*Customise* → *Arrange*, where they also order and hide the widgets). Icons show while something is playing.

## Handing it out

Zip the two files (or the folder with them) and share the zip. Others install it with *Install from file…* in the Customise window. Raise `version` for an update: installing it over the old one keeps the user's settings and saved data, and asks again if it needs more permissions.

Top Notch doesn't check who made a plugin, and tells the user so.

## When something is wrong

| You see | Usually |
|---|---|
| `plugin.json: unknown field …` | A typo, or a field in the wrong place |
| `Not allowed: this needs the "…" permission` | It's missing from `permissions`, or the user took it back. While developing, a permission you add later is off until you switch it on |
| `Not shown: "places" …` | Add `"widget"`, `"icon"` or `"button"` to `places` |
| `It didn't start in time`, `It stopped responding` | A loop that doesn't end |
| The pop-up doesn't appear | Do Not Disturb is on, or one of the notch's own pop-ups was showing |
