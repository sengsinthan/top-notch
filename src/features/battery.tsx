import { useEffect } from "react";
import { BatteryIcon } from "../components/notch/icons";
import { WidgetCard } from "../components/notch/WidgetFrame";
import { WidgetRow } from "../components/notch/WidgetStack";
import { appError, getSystemStatus, onBattery } from "../services/windowService";
import { batteryAlertAllowed, batteryText, levelText, levelTone, useSystemStatusStore } from "../stores/systemStatusStore";
import { useUiStore } from "../stores/uiStore";
import type { NotchFeature, WidgetProps } from "./types";

/** Windows only announces some levels, so it is read this often, while the widget can be seen. */
const READ_MS = 60_000;

function useLevel() {
  useEffect(() => {
    const read = () =>
      getSystemStatus().then(
        (s) => useSystemStatusStore.setState({ level: s.battery }),
        (e) => appError("system_status failed", e),
      );
    read();
    const timer = window.setInterval(read, READ_MS);
    return () => window.clearInterval(timer);
  }, []);
  return useSystemStatusStore((s) => s.level) ?? { percent: 0, pluggedIn: false };
}

function BatteryRow() {
  const level = useLevel();
  const tone = levelTone(level);
  const icon = <BatteryIcon size={20} level={level.percent / 100} charging={level.pluggedIn} className={tone ? `hud-${tone}` : "text-notch-fg/85"} />;
  return <WidgetRow id="battery" icon={icon} title={`${level.percent}%`} text={levelText(level)} />;
}

function BatteryWidget({ accent }: WidgetProps) {
  const level = useLevel();
  const tone = levelTone(level);
  return (
    <WidgetCard
      icon={<BatteryIcon size={34} level={level.percent / 100} charging={level.pluggedIn} className={tone && `hud-${tone}`} />}
      title={`${level.percent}%`}
      text={levelText(level)}
      bar={level.percent / 100}
      accent={tone ? `var(--${tone})` : accent}
    />
  );
}

const useHasBattery = () => useSystemStatusStore((s) => s.level !== null);

/** Its level, plugging in, unplugging, low and full battery. (`useSystemStatus` finds out whether there is a battery.) */
export const battery: NotchFeature = {
  id: "battery",
  useSetup() {
    useEffect(() => {
      const off = onBattery((alert) => {
        useSystemStatusStore.setState({ level: { percent: alert.percent, pluggedIn: alert.pluggedIn } });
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
    useShown: useHasBattery,
  },
  widget: { name: "Battery", Icon: (p) => <BatteryIcon level={0.7} {...p} />, Open: BatteryWidget, Row: BatteryRow, useShown: useHasBattery },
};
