import { useEffect } from "react";
import { useShallow } from "zustand/react/shallow";
import { MusicIcon, PluginIcon } from "../components/notch/icons";
import { MusicRow, MusicWidget } from "../components/notch/MusicWidget";
import { PluginRow, PluginWidget } from "../components/notch/PluginWidget";
import { useMediaStore } from "../stores/mediaStore";
import { usePluginStore, type ActivePlugin } from "../stores/pluginStore";
import { MUSIC, useUiStore, type View } from "../stores/uiStore";
import { ordered, type Arrangement } from "../utils/arrangement";
import type { FeatureWidget } from "./types";
import { FEATURES } from ".";

/** One of the widgets stacked in the open notch (`WidgetStack`). */
export interface NotchWidget extends Omit<FeatureWidget, "useShown"> {
  id: string;
}

const music: NotchWidget = { id: MUSIC, name: "Music", Icon: MusicIcon, Row: MusicRow, Open: MusicWidget };

/** Kept, as a component made anew each time would be a different one to React. */
const pluginWidgets = new Map<string, NotchWidget>();

function pluginWidget({ id, name, path }: ActivePlugin): NotchWidget {
  const key = JSON.stringify([id, name, path]);
  let widget = pluginWidgets.get(key);
  if (!widget) {
    widget = {
      id: `plugin:${id}`,
      name,
      Icon: (p) => <PluginIcon path={path} {...p} />,
      Row: () => <PluginRow id={id} />,
      Open: ({ accent }) => <PluginWidget id={id} accent={accent} />,
    };
    pluginWidgets.set(key, widget);
  }
  return widget;
}

/** All of them in their usual order, hidden ones included. Changes only when one comes or goes, not with what they show. */
export function useWidgets(): NotchWidget[] {
  const plugins = usePluginStore(useShallow((s) => s.active.filter((p) => p.widget).map(pluginWidget)));
  const features = FEATURES.flatMap(({ id, widget }) => {
    const shown = widget?.useShown?.() ?? true;
    return widget && shown ? [{ id, ...widget }] : [];
  });
  return [music, ...plugins, ...features];
}

/** The ids to show, as the user arranged them. The music is always there. */
export function shownWidgets(ids: string[], a: Arrangement): string[] {
  return ordered(ids, a).filter((id) => id === MUSIC || !a.hidden.includes(id));
}

export function useShownWidgets(): NotchWidget[] {
  const widgets = useWidgets();
  const arrangement = useUiStore((s) => s.settings.widgets);
  return shownWidgets(widgets.map((w) => w.id), arrangement).map((id) => widgets.find((w) => w.id === id)!);
}

/** The widget that is open when the notch opens: the music while it plays, else the first plugin's that is in the middle of something. */
export function firstWidget(playing: boolean, active: ActivePlugin[], a: Arrangement): string {
  const busy = active.filter((p) => p.widget?.active).map((p) => `plugin:${p.id}`);
  return (playing ? undefined : shownWidgets(busy, a)[0]) ?? MUSIC;
}

const closed = (view: View) => view === "compact" || view === "peek";

/** Chooses the open widget each time the notch opens; from then on, the user does. Mount once at the root. */
export function useFirstWidget(): void {
  useEffect(
    () =>
      useUiStore.subscribe((now, before) => {
        if (!closed(before.view) || closed(now.view)) return;
        const { status } = useMediaStore.getState().state;
        now.setWidget(firstWidget(status === "playing" || status === "changing", usePluginStore.getState().active, now.settings.widgets));
      }),
    [],
  );
}
