import { create } from "zustand";

export interface AudioLevelStore {
  /** The player's current loudness 0–1; null when it isn't being measured or can't be found. */
  level: number | null;
  setLevel(level: number | null): void;
}

export const useAudioLevelStore = create<AudioLevelStore>((set) => ({
  level: null,
  setLevel: (level) => set({ level: level === null ? null : Math.max(0, Math.min(1, level)) }),
}));
