import { useEffect } from "react";
import { BatteryIcon } from "../components/notch/icons";
import { onBattery } from "../services/windowService";
import { batteryAlertAllowed, batteryText, useSystemStatusStore } from "../stores/systemStatusStore";
import { useUiStore } from "../stores/uiStore";
import type { NotchFeature } from "./types";

/** Plugging in, unplugging, low and full battery. (`useSystemStatus` finds out whether there is a battery.) */
export const battery: NotchFeature = {
  id: "battery",
  useSetup() {
    useEffect(() => {
      const off = onBattery((alert) => {
        useSystemStatusStore.setState({ hasBattery: true });
        const { dndActive, showBattery } = useSystemStatusStore.getState();
        if (useUiStore.getState().settings.showBattery && batteryAlertAllowed(alert, dndActive)) showBattery(alert);
      });
      return () => {
        off.then((f) => f());
      };
    }, []);
  },
  useHud() {
    const alert = useSystemStatusStore((s) => s.battery);
    if (!alert) return null;
    const text = batteryText(alert);
    const tone = alert.kind === "critical" ? "danger" : alert.kind === "low" ? "warn" : undefined;
    return {
      key: `battery-${alert.kind}`,
      priority: 4, // a low battery matters most
      label: text,
      icon: (
        <BatteryIcon
          size={17}
          level={alert.percent / 100}
          charging={alert.pluggedIn && alert.kind !== "full"}
          className={`shrink-0 ${tone ? `hud-${tone}` : "text-notch-fg/85"}`}
        />
      ),
      bar: null,
      text,
      bright: true,
      tone,
    };
  },
  row: {
    tab: "alerts",
    setting: "showBattery",
    label: "Battery and charging",
    hint: "Plugging in, unplugging, low and fully charged",
    switchLabel: "Show battery and charging",
    useShown: () => useSystemStatusStore((s) => s.hasBattery),
  },
};
