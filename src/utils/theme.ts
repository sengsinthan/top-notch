/** The pill's palette (the CSS for each is in notch.css, under Themes). */
export type Theme = "black" | "glass" | "light";
/** Colour of the progress bar, waveform and volume bar. */
export type Accent = "artwork" | "mono" | "blue" | "purple" | "pink" | "red" | "orange" | "green";

export const THEMES: Array<[Theme, string]> = [
  ["black", "Black"],
  ["glass", "Glass"],
  ["light", "Light"],
];

/** Fixed accents, tuned to read on dark and on light themes. */
const FIXED: Record<Exclude<Accent, "artwork" | "mono">, { dark: string; light: string }> = {
  blue: { dark: "#5eb0ff", light: "#0a6cf0" },
  purple: { dark: "#b79bff", light: "#7c4dff" },
  pink: { dark: "#ff7eb6", light: "#e0337e" },
  red: { dark: "#ff6b6b", light: "#e03131" },
  orange: { dark: "#ffa94d", light: "#e8590c" },
  green: { dark: "#5fd88a", light: "#1f9d55" },
};

export const ACCENTS: Array<{ value: Accent; label: string }> = [
  { value: "artwork", label: "Artwork" },
  { value: "mono", label: "None" },
  { value: "blue", label: "Blue" },
  { value: "purple", label: "Purple" },
  { value: "pink", label: "Pink" },
  { value: "red", label: "Red" },
  { value: "orange", label: "Orange" },
  { value: "green", label: "Green" },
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

/**
 * A swatch's fill in the settings row. Artwork shows the colour taken from
 * the artwork playing now (a soft gradient when there is none); None shows
 * the theme's own colour.
 */
export function swatchColor(accent: Accent, theme: Theme, artwork: Hue | null = null): string {
  if (accent === "artwork") {
    return accentColor("artwork", theme, artwork) ?? "conic-gradient(from 210deg, #ff7eb6, #ffa94d, #5fd88a, #5eb0ff, #b79bff, #ff7eb6)";
  }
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
