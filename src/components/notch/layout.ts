import type { NotchStyle, SettingsTab, View } from "../../stores/uiStore";
import { SHORTCUT_ACTIONS } from "../../utils/shortcuts";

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
  /** With the lyrics panel (current and next line) under the track. */
  expandedLyrics: { w: 420, h: 224 },
  /** With the whole song's lyrics there instead. */
  expandedFullLyrics: { w: 420, h: 400 },
  expandedIdle: { w: 360, h: 112 },
  settings: { w: 420, h: 524 }, // Behaviour with the features' rows (the tallest tab)
} satisfies Record<string, Size>;

/** Settings height per tab (header 58 + content + 16 padding, measured), so no tab has empty space. */
export const SETTINGS_HEIGHT: Record<SettingsTab, number> = {
  general: 358, // 3 cards (Notch style) + footer; + DISTANCE_ROW_HEIGHT for Island, + UPDATE_ROW_HEIGHT per update row
  behaviour: 470, // 4 notch rows + 2 music rows + update checks, with gaps; + a row per feature (see MAX_BEHAVIOUR_ROWS)
  players: 244, // lyrics card + gap + one player row; grows by a row per player (see MAX_PLAYER_ROWS)
  alerts: 136, // gap + Do Not Disturb; + a row each for the new song, the features and quiet hours (see MAX_ALERT_ROWS)
  shortcuts: 442, // switch + 7 shortcuts; + SHORTCUT_WARN_HEIGHT per shortcut another app uses
};

/** General's "Distance from top" row, shown only in Island style. */
export const DISTANCE_ROW_HEIGHT = 44;

/** Height of one optional General row ("Update available", "Updated to …"). */
export const UPDATE_ROW_HEIGHT = 54;
/** At most this many optional rows show on General at once. */
export const MAX_EXTRA_ROWS = 2;

/** A shortcut row grows by this much when it says "In use by another app". */
export const SHORTCUT_WARN_HEIGHT = 9;

/** Players beyond this many scroll inside the card. */
export const MAX_PLAYER_ROWS = 4;
/** Alerts has room for this many rows, besides Do Not Disturb; with more, its first card scrolls. */
export const MAX_ALERT_ROWS = 6;
/** Behaviour's first card has this many rows of its own… */
export const BEHAVIOUR_ROWS = 4;
/** …and room for this many of the features'; with more, it scrolls. */
export const MAX_BEHAVIOUR_ROWS = 1;

/** A widget that isn't open, in the expanded notch. */
export const ROW_HEIGHT = 48;

/** Transparent margin around the pill for its shadow and hover growth. */
export const MARGIN_X = 16;
export const MARGIN_BOTTOM = 22;

export interface SizeOptions {
  /** Optional rows showing on General (update ready, what's new). */
  extraRows?: number;
  /** General shows "Distance from top" (Island style). */
  distanceRow?: boolean;
  /** Rows on Players (at least one: "No players yet"). */
  playerRows?: number;
  /** Rows on Alerts, besides Do Not Disturb. */
  alertRows?: number;
  /** The features' rows on Behaviour. */
  behaviourRows?: number;
  /** Shortcuts flagged as used by another app. */
  shortcutWarnRows?: number;
  /** The open widget isn't the music's: it has the player's size without lyrics, with or without a track. */
  widget?: boolean;
  /** Widgets that aren't open, a row each. */
  rows?: number;
  /** The expanded player shows its lyrics panel. */
  lyrics?: boolean;
  /** It shows the whole song's lyrics instead. */
  fullLyrics?: boolean;
  /** The open view is a feature's (`src/features`): its size, and a view whose area it must cover as well for now. */
  feature?: { size: Size; covers: View | null } | null;
}

export function pillSize(
  view: View,
  hasMedia: boolean,
  settingsTab: SettingsTab = "general",
  options: SizeOptions = {},
): Size {
  const {
    extraRows = 0,
    distanceRow = false,
    playerRows = 1,
    alertRows = 0,
    behaviourRows = 0,
    shortcutWarnRows = 0,
    widget = false,
    rows = 0,
    lyrics = false,
    fullLyrics = false,
    feature = null,
  } = options;
  if (feature) {
    const { size, covers } = feature;
    if (covers === null || covers === view) return size;
    const under = pillSize(covers, hasMedia, settingsTab, { ...options, feature: null });
    return { w: Math.max(size.w, under.w), h: Math.max(size.h, under.h) };
  }
  if (view === "settings") {
    let extra = 0;
    if (settingsTab === "general") {
      extra = Math.min(extraRows, MAX_EXTRA_ROWS) * UPDATE_ROW_HEIGHT + (distanceRow ? DISTANCE_ROW_HEIGHT : 0);
    }
    if (settingsTab === "shortcuts") extra = Math.min(shortcutWarnRows, SHORTCUT_ACTIONS.length) * SHORTCUT_WARN_HEIGHT;
    if (settingsTab === "behaviour") extra = Math.min(behaviourRows, MAX_BEHAVIOUR_ROWS) * UPDATE_ROW_HEIGHT;
    if (settingsTab === "alerts") extra = Math.min(alertRows, MAX_ALERT_ROWS) * UPDATE_ROW_HEIGHT;
    if (settingsTab === "players") extra = (Math.min(Math.max(playerRows, 1), MAX_PLAYER_ROWS) - 1) * UPDATE_ROW_HEIGHT;
    return { w: SIZES.settings.w, h: SETTINGS_HEIGHT[settingsTab] + extra };
  }
  if (view === "peek") return hasMedia ? SIZES.peek : SIZES.compactIdle;
  if (view === "expanded") {
    const music = !hasMedia ? SIZES.expandedIdle : fullLyrics ? SIZES.expandedFullLyrics : lyrics ? SIZES.expandedLyrics : SIZES.expanded;
    const open = widget ? SIZES.expanded : music;
    // With more than fit, they scroll.
    return rows === 0 ? open : { w: SIZES.expanded.w, h: Math.min(open.h + rows * ROW_HEIGHT, MAX_PILL.h) };
  }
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
