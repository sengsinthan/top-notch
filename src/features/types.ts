import type { ComponentType, ReactNode } from "react";
import type { Size } from "../components/notch/layout";
import type { Settings, View } from "../stores/uiStore";

/** What a pop-up over the pill shows. */
export interface HudContent {
  key: string;
  /**
   * With several to show, the highest wins: 5 the microphone's mute, 4 the
   * battery, 3 an app starting the microphone or camera, 2 a lock key, 1 the
   * system volume.
   */
  priority: number;
  label: string;
  icon: ReactNode;
  /** 0–1 for a level; null for text only. */
  bar: number | null;
  text: string;
  bright?: boolean;
  tone?: "warn" | "danger";
}

/** The settings that are a plain on/off switch. */
type SwitchSetting = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];

/** The settings tabs with room for the features' switches. */
export type FeatureTab = "behaviour" | "alerts";

export interface FeatureRow {
  tab: FeatureTab;
  setting: SwitchSetting;
  label: string;
  hint: string;
  switchLabel: string;
  /** False while it makes no sense on this PC. */
  useShown?(): boolean;
}

/** A view of its own, in place of the player's. */
export interface FeatureView {
  /** `setView(name)` opens it. */
  name: View;
  Component: ComponentType;
  /** It must fit the native window (`MAX_PILL`). */
  size: Size;
  /** A view whose area it must cover as well for now, so that the pill doesn't shrink; null for none. */
  useCovers?(): View | null;
}

/** A part of the notch that plugs in from the list in `index.ts`, so the notch itself doesn't have to know it. */
export interface NotchFeature {
  id: string;
  /** Wires its events into its store. Called once, at the root. */
  useSetup(): void;
  /** Its pop-up while it has something to show, which also brings back a hidden pill. */
  useHud?(): HudContent | null;
  view?: FeatureView;
  /** Its button in the expanded notch, left of the others. Renders nothing while there's no use for it. */
  Button?: ComponentType;
  /** Its small icon in the collapsed pill. Renders nothing while there's nothing to say. */
  Badge?: ComponentType;
  /** Its on/off switch in Settings. */
  row?: FeatureRow;
}
