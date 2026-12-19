import type { NotchStyle, SettingsTab, View } from "../../stores/uiStore";

export interface Size {
  w: number;
  h: number;
}

/** Pill sizes in logical px. */
export const SIZES = {
  compact: { w: 264, h: 36 },
  compactIdle: { w: 176, h: 36 },
  peek: { w: 340, h: 64 },
  expanded: { w: 420, h: 172 },
  expandedIdle: { w: 360, h: 112 },
  settings: { w: 420, h: 378 },
} satisfies Record<string, Size>;

/** Settings height per tab (header 58 + content + 16 padding, measured), so no tab has empty space. */
export const SETTINGS_HEIGHT: Record<SettingsTab, number> = {
  general: 324,
  behaviour: 287,
  alerts: 180,
  shortcuts: 303,
};

/** Extra height on General while the Updates row shows (an update is ready). */
export const UPDATE_ROW_HEIGHT = 54;

/** Transparent margin around the pill for its shadow and hover growth. */
export const MARGIN_X = 16;
export const MARGIN_BOTTOM = 22;

export function pillSize(view: View, hasMedia: boolean, settingsTab: SettingsTab = "general", updateRow = false): Size {
  if (view === "settings") {
    const extra = settingsTab === "general" && updateRow ? UPDATE_ROW_HEIGHT : 0;
    return { w: SIZES.settings.w, h: SETTINGS_HEIGHT[settingsTab] + extra };
  }
  if (view === "peek") return hasMedia ? SIZES.peek : SIZES.compactIdle;
  if (view === "expanded") return hasMedia ? SIZES.expanded : SIZES.expandedIdle;
  return hasMedia ? SIZES.compact : SIZES.compactIdle;
}

export function topGap(style: NotchStyle, topOffset: number): number {
  return style === "notch" ? 0 : topOffset;
}

/** The largest pill; the native window is sized for it once and never resized while animating. */
export const MAX_PILL: Size = {
  w: Math.max(...Object.values(SIZES).map((s) => s.w)),
  h: Math.max(...Object.values(SIZES).map((s) => s.h)),
};

export function windowSize(pill: Size, gap: number): Size {
  return { w: pill.w + MARGIN_X * 2, h: gap + pill.h + MARGIN_BOTTOM };
}

/** Extra hit area around the pill, covering the hover scale-up. */
export const HIT_PADDING = 6;

/** Pill rectangle (plus padding) in window coordinates; the pill is centred horizontally. */
export function hitRect(pill: Size, gap: number) {
  const win = windowSize(MAX_PILL, gap);
  return {
    x: (win.w - pill.w) / 2 - HIT_PADDING,
    y: Math.max(0, gap - HIT_PADDING),
    w: pill.w + HIT_PADDING * 2,
    h: pill.h + Math.min(gap, HIT_PADDING) + HIT_PADDING,
  };
}

export function radii(view: View, size: Size, style: NotchStyle) {
  const r = view === "compact" || view === "peek" ? size.h / 2 : 32;
  const top = style === "notch" ? 0 : r;
  return {
    borderTopLeftRadius: top,
    borderTopRightRadius: top,
    borderBottomLeftRadius: r,
    borderBottomRightRadius: r,
  };
}

/** Dynamic Island-like spring: fluid, with only a hint of overshoot. */
export const PILL_SPRING = { type: "spring", visualDuration: 0.42, bounce: 0.16 } as const;
export const EASE_OUT = [0.22, 1, 0.36, 1] as const;
