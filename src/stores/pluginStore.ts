import { create } from "zustand";
import { EMPTY_WIDGET, type PluginButtonState, type PluginIconState, type PluginPopup, type PluginWidgetState } from "../plugins/messages";
import type { Manifest, Place } from "../plugins/types";

/** A running plugin, as far as the notch shows it. */
export interface ActivePlugin {
  id: string;
  name: string;
  /** SVG path, or null for the general plugin icon. */
  path: string | null;
  places: Place[];
  icon: PluginIconState | null;
  button: PluginButtonState;
  /** null when it has none. */
  widget: PluginWidgetState | null;
}

/** As it starts, before it has said what to show. */
export function activePlugin(id: string, m: Manifest): ActivePlugin {
  return { id, name: m.name, path: m.icon, places: m.places, icon: null, button: { label: "", on: false }, widget: m.places.includes("widget") ? EMPTY_WIDGET : null };
}

interface PluginStore {
  active: ActivePlugin[];
  popup: (PluginPopup & { id: string }) | null;
  add(plugin: ActivePlugin): void;
  patch(id: string, patch: Partial<Pick<ActivePlugin, "icon" | "button" | "widget">>): void;
  remove(id: string): void;
  show(id: string, popup: PluginPopup): void;
}

let hideTimer: ReturnType<typeof setTimeout> | undefined;

export const usePluginStore = create<PluginStore>((set) => ({
  active: [],
  popup: null,
  // By id, so that their order doesn't depend on which one started first.
  add: (plugin) => set((s) => ({ active: [...s.active.filter((p) => p.id !== plugin.id), plugin].sort((a, b) => (a.id < b.id ? -1 : 1)) })),
  patch: (id, patch) => set((s) => ({ active: s.active.map((p) => (p.id === id ? { ...p, ...patch } : p)) })),
  remove: (id) => set((s) => ({ active: s.active.filter((p) => p.id !== id), popup: s.popup?.id === id ? null : s.popup })),
  show(id, popup) {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => set({ popup: null }), popup.ms);
    set({ popup: { ...popup, id } });
  },
}));
