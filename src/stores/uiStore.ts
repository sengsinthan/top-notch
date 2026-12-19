import { create } from "zustand";
import { persist } from "zustand/middleware";

export type View = "compact" | "expanded" | "settings";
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
}

export const DEFAULT_SETTINGS: Settings = {
  style: "island",
  topOffset: 8,
  tintFromArtwork: true,
  autoCollapse: true,
  expandOnHover: false,
};

interface UiStore {
  view: View;
  settings: Settings;
  setView(v: View): void;
  toggleExpanded(): void;
  updateSettings(patch: Partial<Settings>): void;
}

export const useUiStore = create<UiStore>()(
  persist(
    (set) => ({
      view: "compact",
      settings: DEFAULT_SETTINGS,
      setView: (view) => set({ view }),
      toggleExpanded: () => set((s) => ({ view: s.view === "compact" ? "expanded" : "compact" })),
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
