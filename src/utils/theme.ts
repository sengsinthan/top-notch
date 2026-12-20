/** The pill's palette (the CSS for each is in notch.css, under Themes). */
export type Theme = "black" | "glass" | "light";
/** Colour of the progress bar, waveform and volume bar. */
export type Accent = "artwork" | "mono" | "blue" | "green" | "pink" | "orange";

export const THEMES: Array<[Theme, string]> = [
  ["black", "Black"],
  ["glass", "Glass"],
  ["light", "Light"],
];

/** Fixed accents, tuned to read on dark and on light themes. */
const FIXED: Record<Exclude<Accent, "artwork" | "mono">, { dark: string; light: string }> = {
  blue: { dark: "#60a5fa", light: "#2563eb" },
  green: { dark: "#4ade80", light: "#16a34a" },
  pink: { dark: "#f472b6", light: "#db2777" },
  orange: { dark: "#fb923c", light: "#ea580c" },
};

export const ACCENTS: Array<{ value: Accent; label: string }> = [
  { value: "artwork", label: "From the artwork" },
  { value: "mono", label: "None" },
  { value: "blue", label: "Blue" },
  { value: "green", label: "Green" },
  { value: "pink", label: "Pink" },
  { value: "orange", label: "Orange" },
];

/** Hue (0–360) and saturation (0–1) sampled from the artwork. */
export interface Hue {
  h: number;
  s: number;
}

/**
 * The accent colour to use, or null for the theme's own (white on dark,
 * black on light). An artwork accent waits for the artwork's hue.
 */
export function accentColor(accent: Accent, theme: Theme, artwork: Hue | null): string | null {
  const light = theme === "light";
  if (accent === "mono") return null;
  if (accent === "artwork") {
    if (!artwork) return null;
    const sat = Math.round(Math.min(85, Math.max(35, artwork.s * 100)));
    // Lighter on dark backgrounds, darker on light, so it always reads.
    return `hsl(${Math.round(artwork.h)} ${sat}% ${light ? 40 : 68}%)`;
  }
  return FIXED[accent][light ? "light" : "dark"];
}

/** A swatch colour for the settings row (artwork shows a gradient instead). */
export function swatchColor(accent: Accent, theme: Theme): string {
  if (accent === "artwork") return "conic-gradient(#f472b6, #fb923c, #facc15, #4ade80, #60a5fa, #a78bfa, #f472b6)";
  return accentColor(accent, theme, null) ?? "var(--color-notch-fg)";
}

export function cleanTheme(v: unknown): Theme {
  return THEMES.some(([t]) => t === v) ? (v as Theme) : "black";
}

/** Saved accent, or one from the old "Tint with artwork colour" switch. */
export function cleanAccent(v: unknown, tintFromArtwork: unknown): Accent {
  if (ACCENTS.some((a) => a.value === v)) return v as Accent;
  return tintFromArtwork === false ? "mono" : "artwork";
}
