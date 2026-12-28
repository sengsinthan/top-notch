import type { View } from "../stores/uiStore";
import { lockKeys } from "./lockKeys";
import { shelf } from "./shelf";
import type { FeatureView, HudContent, NotchFeature } from "./types";

/** Every feature, the most important pop-up first. Fixed while the app runs, so their hooks can be called in a loop. */
export const FEATURES: readonly NotchFeature[] = [lockKeys, shelf];

export function useFeatures(): void {
  for (const f of FEATURES) f.useSetup();
}

/** The pop-up to show, if any feature has one. */
export function useFeatureHud(): HudContent | null {
  // Every hook runs each time, whichever pop-up wins.
  return FEATURES.map((f) => f.useHud?.() ?? null).find((hud) => hud !== null) ?? null;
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
