import { useEffect } from "react";
import { VolumeIcon } from "../components/notch/icons";
import { onSystemVolume } from "../services/windowService";
import { useSystemStatusStore } from "../stores/systemStatusStore";
import { useSystemVolumeStore } from "../stores/systemVolumeStore";
import { useUiStore } from "../stores/uiStore";
import type { NotchFeature } from "./types";

/** The system volume changed, from anywhere. */
export const systemVolume: NotchFeature = {
  id: "systemVolume",
  useSetup() {
    useEffect(() => {
      const off = onSystemVolume(({ level, muted }) => {
        // Do Not Disturb silences the pop-ups (not the notch's own controls).
        if (useSystemStatusStore.getState().dndActive) return;
        if (useUiStore.getState().settings.showSystemVolume) useSystemVolumeStore.getState().show(level, muted);
      });
      return () => {
        off.then((f) => f());
      };
    }, []);
  },
  useHud() {
    const { visible, level, muted } = useSystemVolumeStore();
    if (!visible) return null;
    const pct = Math.round(level * 100);
    const shown = muted ? 0 : level;
    return {
      key: "system",
      priority: 1,
      label: muted ? "System volume muted" : `System volume ${pct}%`,
      icon: <VolumeIcon size={15} level={shown} className="shrink-0 text-notch-fg/85" />,
      bar: shown,
      text: muted ? "Muted" : `${pct}%`,
    };
  },
  row: {
    tab: "alerts",
    setting: "showSystemVolume",
    label: "System volume",
    hint: "Changes from volume keys, the taskbar or other apps",
    switchLabel: "Show system volume changes",
  },
};
