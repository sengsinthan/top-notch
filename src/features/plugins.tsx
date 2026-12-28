import { PluginIcon } from "../components/notch/icons";
import { usePlugins } from "../hooks/usePlugins";
import { useFirstWidget } from "../hooks/useWidget";
import { usePluginStore } from "../stores/pluginStore";
import type { NotchFeature } from "./types";

/** Plugins made by others: they run in a sandbox (src/plugins) and only send what to show. Their buttons and icons are in `items.tsx`, their widgets in `PluginWidget.tsx`. */
export const plugins: NotchFeature = {
  id: "plugins",
  useSetup() {
    usePlugins();
    useFirstWidget();
  },
  useHud() {
    const popup = usePluginStore((s) => s.popup);
    const path = usePluginStore((s) => s.active.find((p) => p.id === s.popup?.id)?.path ?? null);
    if (!popup) return null;
    return {
      key: `plugin-${popup.id}`,
      priority: 0, // the notch's own come first
      label: popup.text,
      icon: <PluginIcon path={path} size={16} className={`shrink-0 ${popup.tone ? `hud-${popup.tone}` : "text-notch-fg/85"}`} />,
      bar: popup.bar,
      text: popup.text,
      bright: true,
      tone: popup.tone,
    };
  },
};
