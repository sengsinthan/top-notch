import { useEffect } from "react";
import { useMediaStore } from "../stores/mediaStore";
import { usePluginStore, type ActivePlugin } from "../stores/pluginStore";
import { useUiStore, type View } from "../stores/uiStore";
import { ordered, type Arrangement } from "../utils/arrangement";

/** The plugin whose widget is the open one; undefined for the music, also when that plugin has stopped. */
export function useWidget(): ActivePlugin | undefined {
  const id = useUiStore((s) => s.widget);
  return usePluginStore((s) => (id === null ? undefined : s.active.find((p) => p.id === id && p.widget)));
}

/**
 * The widget to open with: the music while it plays, else the first plugin's
 * that is in the middle of something. Ones the user hid stay out of it.
 */
export function firstWidget(playing: boolean, active: ActivePlugin[], buttons: Arrangement): string | null {
  if (playing) return null;
  const busy = active.filter((p) => p.widget?.active).map((p) => `plugin:${p.id}`);
  const first = ordered(busy, buttons).find((id) => !buttons.hidden.includes(id));
  return first?.slice("plugin:".length) ?? null;
}

const closed = (view: View) => view === "compact" || view === "peek";

/** Chooses the widget each time the notch opens; from then on, the user does. Mount once at the root. */
export function useFirstWidget(): void {
  useEffect(
    () =>
      useUiStore.subscribe((now, before) => {
        if (!closed(before.view) || closed(now.view)) return;
        const { status } = useMediaStore.getState().state;
        now.setWidget(firstWidget(status === "playing" || status === "changing", usePluginStore.getState().active, now.settings.buttons));
      }),
    [],
  );
}
