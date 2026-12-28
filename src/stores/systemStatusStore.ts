import { create } from "zustand";
import type { BatteryAlert, SystemStatus } from "../services/windowService";
import { HUD_MS } from "./volumeStore";

/** Low-battery warnings stay up longer than the other alerts. */
export const BATTERY_WARNING_MS = 4000;

export type BatteryLevel = NonNullable<SystemStatus["battery"]>;

interface SystemStatusStore {
  /** As last read; null on a PC without a battery (its setting and widget are hidden then). */
  level: BatteryLevel | null;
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
  level: null,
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

/** What the battery widget says beside the level. */
export function levelText({ percent, pluggedIn }: BatteryLevel): string {
  return !pluggedIn ? "On battery" : percent >= 100 ? "Fully charged" : "Charging";
}

/** As the warnings: from 20 % and 10 % down. */
export function levelTone({ percent, pluggedIn }: BatteryLevel): "warn" | "danger" | undefined {
  return pluggedIn || percent > 20 ? undefined : percent > 10 ? "warn" : "danger";
}

/** Low and very low battery still show during Do Not Disturb. */
export function batteryAlertAllowed(a: BatteryAlert, dnd: boolean): boolean {
  return !dnd || a.kind === "low" || a.kind === "critical";
}
