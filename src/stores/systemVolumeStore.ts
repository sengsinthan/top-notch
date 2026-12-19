import { create } from "zustand";
import { HUD_MS } from "./volumeStore";

export interface SystemVolumeStore {
  /** The system volume display is showing. */
  visible: boolean;
  /** 0–1 */
  level: number;
  muted: boolean;
  /** A change reported by Windows: show it for a moment. */
  show(level: number, muted: boolean): void;
}

let hideTimer: ReturnType<typeof setTimeout> | undefined;

export const useSystemVolumeStore = create<SystemVolumeStore>((set) => ({
  visible: false,
  level: 0,
  muted: false,
  show(level, muted) {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => set({ visible: false }), HUD_MS);
    set({ visible: true, level: Math.max(0, Math.min(1, level)), muted });
  },
}));
