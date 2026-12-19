import { create } from "zustand";
import { persist } from "zustand/middleware";

/** `peek` is the short banner shown when the track changes while collapsed. */
export type View = "compact" | "peek" | "expanded" | "settings";
export type NotchStyle = "island" | "notch";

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
};

interface UiStore {
  view: View;
  /** Pointer is over the pill (from the native cursor watcher). */
  hovered: boolean;
  /** A full-screen app is in front (the native window is hidden meanwhile). */
  fullscreen: boolean;
  settings: Settings;
  setView(v: View): void;
  setHovered(h: boolean): void;
  setFullscreen(f: boolean): void;
  updateSettings(patch: Partial<Settings>): void;
}

export const useUiStore = create<UiStore>()(
  persist(
    (set) => ({
      view: "compact",
      hovered: false,
      fullscreen: false,
      settings: DEFAULT_SETTINGS,
      setView: (view) => set({ view }),
      setHovered: (hovered) => set({ hovered }),
      setFullscreen: (fullscreen) => set({ fullscreen }),
      updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
    }),
    {
      name: "top-notch.settings",
      version: 1,
      partialize: (s) => ({ settings: s.settings }),
      merge: (persisted, current) => ({
        ...current,
        settings: { ...DEFAULT_SETTINGS, ...((persisted as Partial<UiStore>)?.settings ?? {}) },
      }),
    },
  ),
);
