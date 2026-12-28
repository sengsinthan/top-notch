import { useEffect } from "react";
import type { View } from "../stores/uiStore";
import { arrange } from "./arrange";
import { battery } from "./battery";
import { lockKeys } from "./lockKeys";
import { micCamera } from "./micCamera";
import { plugins } from "./plugins";
import { shelf } from "./shelf";
import { systemVolume } from "./systemVolume";
import type { FeatureTab, FeatureView, HudContent, NotchFeature } from "./types";

/** Every feature, in the order of their rows in Settings. Fixed while the app runs, so their hooks can be called in a loop. */
export const FEATURES: readonly NotchFeature[] = [systemVolume, micCamera, lockKeys, battery, shelf, arrange, plugins];

export function useFeatures(): void {
  for (const f of FEATURES) f.useSetup?.();
}

/** The most important pop-up, if there is any. */
export function topHud(huds: (HudContent | null)[]): HudContent | null {
  return huds.reduce((top, hud) => (hud && (!top || hud.priority > top.priority) ? hud : top), null);
}

/** The pop-up to show, if any feature has one. */
export function useFeatureHud(): HudContent | null {
  return topHud(FEATURES.map((f) => f.useHud?.() ?? null));
}

/**
 * Tells whether a feature has a pop-up. A component of its own, so that a pop-up
 * that keeps changing (the volume while it's dragged) doesn't redraw the whole notch.
 */
export function HudWatcher({ onChange }: { onChange(showing: boolean): void }) {
  const showing = useFeatureHud() !== null;
  useEffect(() => onChange(showing), [onChange, showing]);
  return null;
}

/** How many rows the features have in a settings tab. */
export function useFeatureRows(tab: FeatureTab): number {
  return FEATURES.filter(({ row }) => (row?.useShown?.() ?? true) && row?.tab === tab).length;
}

/** The feature view with this name; undefined for the notch's own views. */
export function featureView(view: View): FeatureView | undefined {
  return FEATURES.find((f) => f.view?.name === view)?.view;
}

/** What `pillSize` needs to know about the open view, if it is a feature's. */
export function useFeatureSize(view: View) {
  const covers = FEATURES.map((f) => f.view?.useCovers?.() ?? null);
  const i = FEATURES.findIndex((f) => f.view?.name === view);
  const open = FEATURES[i]?.view;
  return open ? { size: open.size, covers: covers[i] } : null;
}
