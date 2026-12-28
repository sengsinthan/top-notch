import { create } from "zustand";
import { persist } from "zustand/middleware";
import { AS_IS, cleanArrangement, type Arrangement } from "../utils/arrangement";
import type { DndMode } from "../utils/dnd";
import { cleanBindings, DEFAULT_BINDINGS, type Bindings } from "../utils/shortcuts";
import { cleanAccent, cleanTheme, type Accent, type Hue, type Theme } from "../utils/theme";

/** `peek` is the short banner shown when the track changes while collapsed; the others belong to features. */
export type View = "compact" | "peek" | "expanded" | "settings" | "shelf";
/** The music's widget, among the ids of the others ("battery", "plugin:…"). */
export const MUSIC = "music";
export type NotchStyle = "island" | "notch";
export type SettingsTab = "general" | "behaviour" | "players" | "alerts" | "shortcuts";

export interface Settings {
  /** Floating capsule, or attached to the top edge like a hardware notch. */
  style: NotchStyle;
  /** Gap above the island (logical px); ignored for the notch style. */
  topOffset: number;
  /** The pill's palette. */
  theme: Theme;
  /** Colour of the progress bar, waveform and volume bar. */
  accent: Accent;
  /** Collapse after the pointer leaves the expanded notch. */
  autoCollapse: boolean;
  /** Expand when hovering the compact pill. */
  expandOnHover: boolean;
  /** Briefly show the new song when the track changes. */
  peekOnTrackChange: boolean;
  /** Hide the pill entirely while nothing is playing. */
  hideWhenIdle: boolean;
  /** Hide the collapsed pill while it would cover the top of a window (a maximised one, usually). */
  hideOverWindows: boolean;
  /** Pause when the headphones disconnect, instead of playing on through the speakers. */
  pauseOnDisconnect: boolean;
  /** Pause while an app uses the microphone, then play on. Off by default: some apps use it all the time. */
  pauseDuringCalls: boolean;
  /** Monitor: "primary", "cursor" (follow the mouse) or a monitor id from `listDisplays`. */
  display: string;
  /** System-wide shortcuts (Ctrl+Alt+…), which work while another app has focus. */
  globalHotkeys: boolean;
  /** Show the system volume in the notch when it changes. */
  showSystemVolume: boolean;
  /** Show which apps use the microphone and camera, a muted microphone while one listens, and pop-ups for them. */
  showMicCamera: boolean;
  /** Files dropped on the notch are kept on a shelf. */
  shelf: boolean;
  /** Show Caps Lock / Num Lock turning on or off. */
  showLockKeys: boolean;
  /** The last version whose "What's new" was seen; null until the first launch records it. */
  lastSeenVersion: string | null;
  /** Look for a new release on GitHub at startup and every 6 hours. */
  checkForUpdates: boolean;
  /** Look up synced lyrics online (LRCLIB). */
  lyrics: boolean;
  /** Show the lyrics under the track in the expanded player (the lyrics button). */
  lyricsPanel: boolean;
  /** Show the current lyric line in the collapsed pill instead of the title. */
  lyricsInPill: boolean;
  /** Apps (display names) the notch never shows or controls. */
  ignoredPlayers: string[];
  /** Apps seen playing before, most recent first, so they can be hidden while closed. */
  knownPlayers: string[];
  /** Show plugging in, unplugging, low and full battery. */
  showBattery: boolean;
  /** Do Not Disturb: off, follow Windows' own, or quiet hours. */
  dndMode: DndMode;
  /** Quiet hours, "HH:MM" (the end may be on the next day). */
  dndStart: string;
  dndEnd: string;
  /** The system-wide shortcuts (Settings → Shortcuts). */
  shortcuts: Bindings;
  /** The expanded notch's widgets and buttons, and the collapsed one's icons, as the user arranged them. */
  widgets: Arrangement;
  buttons: Arrangement;
  icons: Arrangement;
}

export const DEFAULT_SETTINGS: Settings = {
  style: "island",
  topOffset: 8,
  theme: "black",
  accent: "artwork",
  autoCollapse: true,
  expandOnHover: false,
  peekOnTrackChange: true,
  hideWhenIdle: false,
  hideOverWindows: false,
  pauseOnDisconnect: true,
  pauseDuringCalls: false,
  display: "primary",
  globalHotkeys: true,
  showSystemVolume: true,
  showMicCamera: true,
  shelf: true,
  showLockKeys: true,
  lastSeenVersion: null,
  checkForUpdates: true,
  lyrics: true,
  lyricsPanel: true,
  lyricsInPill: false,
  ignoredPlayers: [],
  knownPlayers: [],
  showBattery: true,
  dndMode: "off",
  dndStart: "22:00",
  dndEnd: "07:00",
  shortcuts: DEFAULT_BINDINGS,
  widgets: AS_IS,
  buttons: AS_IS,
  icons: AS_IS,
};

/**
 * A saved list of player names, cleaned up: only non-empty strings, without
 * duplicates. Lists saved in another shape (e.g. objects with a `name`, as an
 * earlier build may have stored) keep their names; anything else is dropped,
 * so bad saved data can't break Settings → Players.
 */
export function nameList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const names = value.map((v) =>
    typeof v === "string" ? v : v && typeof v === "object" && typeof (v as { name?: unknown }).name === "string" ? (v as { name: string }).name : "",
  );
  return [...new Set(names.map((n) => n.trim()).filter((n) => n !== ""))];
}

interface UiStore {
  view: View;
  /** Pointer is over the pill (from the native cursor watcher). */
  hovered: boolean;
  /** A full-screen app is in front (the native window is hidden meanwhile). */
  fullscreen: boolean;
  settings: Settings;
  /** Shortcuts another app already uses (not persisted). */
  hotkeysInUse: string[];
  /** The playing artwork's hue, for the Artwork accent swatch (not persisted). */
  artworkHue: Hue | null;
  /** A new shortcut is being recorded: the global ones are paused meanwhile (not persisted). */
  recordingShortcut: boolean;
  setRecordingShortcut(r: boolean): void;
  /** The open settings section; back to "general" whenever the view changes. */
  settingsTab: SettingsTab;
  /** The expanded player shows the whole song's lyrics, until the notch collapses (not persisted). */
  fullLyrics: boolean;
  /** The id of the expanded notch's open widget; the others are a row each. Chosen each time it opens (not persisted). */
  widget: string;
  setView(v: View): void;
  setWidget(id: string): void;
  setSettingsTab(t: SettingsTab): void;
  setFullLyrics(on: boolean): void;
  setHovered(h: boolean): void;
  setFullscreen(f: boolean): void;
  setHotkeysInUse(keys: string[]): void;
  updateSettings(patch: Partial<Settings>): void;
}

export const useUiStore = create<UiStore>()(
  persist(
    (set) => ({
      view: "compact",
      hovered: false,
      fullscreen: false,
      settings: DEFAULT_SETTINGS,
      hotkeysInUse: [],
      artworkHue: null,
      recordingShortcut: false,
      setRecordingShortcut: (recordingShortcut) => set({ recordingShortcut }),
      settingsTab: "general",
      fullLyrics: false,
      setView: (view) => set((s) => ({ view, settingsTab: "general", fullLyrics: s.fullLyrics && view !== "compact" })),
      widget: MUSIC,
      setWidget: (widget) => set((s) => ({ widget, fullLyrics: s.fullLyrics && widget === MUSIC })),
      setSettingsTab: (settingsTab) => set({ settingsTab }),
      setFullLyrics: (fullLyrics) => set({ fullLyrics }),
      setHovered: (hovered) => set({ hovered }),
      setFullscreen: (fullscreen) => set({ fullscreen }),
      setHotkeysInUse: (hotkeysInUse) => set({ hotkeysInUse }),
      updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
    }),
    {
      name: "top-notch.settings",
      version: 1,
      partialize: (s) => ({ settings: s.settings }),
      merge: (persisted, current) => {
        const saved = (persisted as Partial<UiStore> | undefined)?.settings;
        return {
          ...current,
          settings: {
            ...DEFAULT_SETTINGS,
            ...(saved ?? {}),
            // Saved before "What's new" existed: an update, so announce it.
            lastSeenVersion: saved ? (saved.lastSeenVersion ?? "0.0.0") : null,
            knownPlayers: nameList(saved?.knownPlayers),
            ignoredPlayers: nameList(saved?.ignoredPlayers),
            shortcuts: cleanBindings(saved?.shortcuts),
            widgets: cleanArrangement(saved?.widgets),
            buttons: cleanArrangement(saved?.buttons),
            icons: cleanArrangement(saved?.icons),
            theme: cleanTheme(saved?.theme),
            // Before themes, a switch chose between the artwork colour and none.
            accent: cleanAccent(saved?.accent, (saved as { tintFromArtwork?: unknown } | undefined)?.tintFromArtwork),
            dndMode: (["off", "windows", "scheduled"] as const).includes(saved?.dndMode as DndMode)
              ? (saved?.dndMode as DndMode)
              : "off",
          },
        };
      },
    },
  ),
);
