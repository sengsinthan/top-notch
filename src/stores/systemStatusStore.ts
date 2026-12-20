import { create } from "zustand";
import type { BatteryAlert } from "../services/windowService";
import { HUD_MS } from "./volumeStore";

/** Low-battery warnings stay up longer than the other alerts. */
export const BATTERY_WARNING_MS = 4000;

interface SystemStatusStore {
  /** False on a PC without a battery (the battery setting is hidden then). */
  hasBattery: boolean;
  /** Windows' Do Not Disturb; null when it can't be read. */
  windowsDnd: boolean | null;
  /** Do Not Disturb is on now (by the chosen mode); set by useSystemStatus. */
  dndActive: boolean;
  /** The battery alert showing, if any. */
  battery: BatteryAlert | null;
  showBattery(alert: BatteryAlert): void;
}

let hideTimer: ReturnType<typeof setTimeout> | undefined;

export const useSystemStatusStore = create<SystemStatusStore>((set) => ({
  hasBattery: false,
  windowsDnd: null,
  dndActive: false,
  battery: null,
  showBattery(alert) {
    clearTimeout(hideTimer);
    const warning = alert.kind === "low" || alert.kind === "critical";
    hideTimer = setTimeout(() => set({ battery: null }), warning ? BATTERY_WARNING_MS : HUD_MS * 2);
    set({ battery: alert });
  },
}));

/** What the battery alert says. */
export function batteryText(a: BatteryAlert): string {
  switch (a.kind) {
    case "pluggedIn":
      return `Charging · ${a.percent}%`;
    case "unplugged":
      return `On battery · ${a.percent}%`;
    case "low":
      return `Battery low · ${a.percent}%`;
    case "critical":
      return `Battery very low · ${a.percent}%`;
    case "full":
      return "Fully charged";
  }
}

/** Low and very low battery still show during Do Not Disturb. */
export function batteryAlertAllowed(a: BatteryAlert, dnd: boolean): boolean {
  return !dnd || a.kind === "low" || a.kind === "critical";
}
