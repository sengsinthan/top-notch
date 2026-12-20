import { create } from "zustand";
import { persist } from "zustand/middleware";

/** `peek` is the short banner shown when the track changes while collapsed. */
export type View = "compact" | "peek" | "expanded" | "settings";
export type NotchStyle = "island" | "notch";
export type SettingsTab = "general" | "behaviour" | "alerts" | "shortcuts";

export interface Settings {
  /** Floating capsule, or attached to the top edge like a hardware notch. */
  style: NotchStyle;
  /** Gap above the island (logical px); ignored for the notch style. */
  topOffset: number;
  /** Tint progress and waveform with the artwork's colour. */
  tintFromArtwork: boolean;
  /** Collapse after the pointer leaves the expanded notch. */
  autoCollapse: boolean;
  /** Expand when hovering the compact pill. */
  expandOnHover: boolean;
  /** Briefly show the new song when the track changes. */
  peekOnTrackChange: boolean;
  /** Hide the pill entirely while nothing is playing. */
  hideWhenIdle: boolean;
  /** Monitor: "primary", "cursor" (follow the mouse) or a monitor id from `listDisplays`. */
  display: string;
  /** System-wide shortcuts (Ctrl+Alt+…), which work while another app has focus. */
  globalHotkeys: boolean;
  /** Show the system volume in the notch when it changes. */
  showSystemVolume: boolean;
  /** Show Caps Lock / Num Lock turning on or off. */
  showLockKeys: boolean;
  /** The last version whose "What's new" was seen; null until the first launch records it. */
  lastSeenVersion: string | null;
  /** Look for a new release on GitHub at startup and about once a day. */
  checkForUpdates: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  style: "island",
  topOffset: 8,
  tintFromArtwork: true,
  autoCollapse: true,
  expandOnHover: false,
  peekOnTrackChange: true,
  hideWhenIdle: false,
  display: "primary",
  globalHotkeys: true,
  showSystemVolume: true,
  showLockKeys: true,
  lastSeenVersion: null,
  checkForUpdates: true,
};

interface UiStore {
  view: View;
  /** Pointer is over the pill (from the native cursor watcher). */
  hovered: boolean;
  /** A full-screen app is in front (the native window is hidden meanwhile). */
  fullscreen: boolean;
  settings: Settings;
  /** Shortcuts another app already uses (not persisted). */
  hotkeysInUse: string[];
  /** The open settings section; back to "general" whenever the view changes. */
  settingsTab: SettingsTab;
  setView(v: View): void;
  setSettingsTab(t: SettingsTab): void;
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
      settingsTab: "general",
      setView: (view) => set({ view, settingsTab: "general" }),
      setSettingsTab: (settingsTab) => set({ settingsTab }),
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
          },
        };
      },
    },
  ),
);
