import type { NotchStyle, View } from "../../stores/uiStore";

export interface Size {
  w: number;
  h: number;
}

/** Pill sizes in logical px. */
export const SIZES = {
  compact: { w: 264, h: 36 },
  compactIdle: { w: 176, h: 36 },
  expanded: { w: 420, h: 172 },
  expandedIdle: { w: 360, h: 112 },
  settings: { w: 420, h: 292 },
} satisfies Record<string, Size>;

/** Transparent margin around the pill for its shadow and hover growth. */
export const MARGIN_X = 16;
export const MARGIN_BOTTOM = 22;

export function pillSize(view: View, hasMedia: boolean): Size {
  if (view === "settings") return SIZES.settings;
  if (view === "expanded") return hasMedia ? SIZES.expanded : SIZES.expandedIdle;
  return hasMedia ? SIZES.compact : SIZES.compactIdle;
}

export function topGap(style: NotchStyle, topOffset: number): number {
  return style === "notch" ? 0 : topOffset;
}

export function windowSize(pill: Size, gap: number): Size {
  return { w: pill.w + MARGIN_X * 2, h: gap + pill.h + MARGIN_BOTTOM };
}

export function radii(view: View, size: Size, style: NotchStyle) {
  const r = view === "compact" ? size.h / 2 : 32;
  const top = style === "notch" ? 0 : r;
  return {
    borderTopLeftRadius: top,
    borderTopRightRadius: top,
    borderBottomLeftRadius: r,
    borderBottomRightRadius: r,
  };
}

/** Dynamic Island-like spring: quick, settled, no visible bounce. */
export const PILL_SPRING = { type: "spring", stiffness: 380, damping: 34, mass: 0.9 } as const;
export const EASE_OUT = [0.22, 1, 0.36, 1] as const;
