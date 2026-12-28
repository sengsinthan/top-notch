import { useEffect } from "react";
import { appError, appLog, getSystemStatus, onWindowsDnd } from "../services/windowService";
import { useSystemStatusStore } from "../stores/systemStatusStore";
import { useUiStore } from "../stores/uiStore";
import { dndActive } from "../utils/dnd";

/** How often the quiet-hours schedule is re-checked. */
const SCHEDULE_TICK_MS = 15_000;

/**
 * Whether there is a battery, and Do Not Disturb: reads the starting state,
 * listens for changes from Rust, and keeps `dndActive` up to date (also as the
 * schedule's hours begin and end). Mount once at the root.
 */
export function useSystemStatus(): void {
  const mode = useUiStore((s) => s.settings.dndMode);
  const start = useUiStore((s) => s.settings.dndStart);
  const end = useUiStore((s) => s.settings.dndEnd);
  const windowsDnd = useSystemStatusStore((s) => s.windowsDnd);

  useEffect(() => {
    getSystemStatus().then(
      (s) => useSystemStatusStore.setState({ hasBattery: s.battery !== null, windowsDnd: s.windowsDnd }),
      (e) => appError("system_status failed", e),
    );
    const offDnd = onWindowsDnd((on) => useSystemStatusStore.setState({ windowsDnd: on }));
    return () => {
      offDnd.then((f) => f());
    };
  }, []);

  useEffect(() => {
    const update = () => {
      const active = dndActive(mode, start, end, windowsDnd, new Date());
      if (active !== useSystemStatusStore.getState().dndActive) {
        appLog(`do not disturb: ${active ? "on" : "off"} (${mode})`);
        useSystemStatusStore.setState({ dndActive: active });
      }
    };
    update();
    if (mode !== "scheduled") return;
    const id = window.setInterval(update, SCHEDULE_TICK_MS);
    return () => window.clearInterval(id);
  }, [mode, start, end, windowsDnd]);
}
