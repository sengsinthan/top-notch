import { create } from "zustand";
import { HUD_MS } from "./volumeStore";

export type LockKey = "capsLock" | "numLock";

export interface LockKeyStore {
  /** The lock key display is showing. */
  visible: boolean;
  key: LockKey;
  on: boolean;
  /** Caps Lock or Num Lock was turned on or off: show it for a moment. */
  show(key: LockKey, on: boolean): void;
}

let hideTimer: ReturnType<typeof setTimeout> | undefined;

export const useLockKeyStore = create<LockKeyStore>((set) => ({
  visible: false,
  key: "capsLock",
  on: false,
  show(key, on) {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => set({ visible: false }), HUD_MS);
    set({ visible: true, key, on });
  },
}));

export function lockKeyText(key: LockKey, on: boolean): string {
  return `${key === "capsLock" ? "Caps Lock" : "Num Lock"} ${on ? "on" : "off"}`;
}
