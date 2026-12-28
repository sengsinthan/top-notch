import type { Permission, Place, PluginSetting, SettingValue } from "./types";

// Everything that comes from a plugin is checked here before the notch acts on it.

export interface PluginPopup {
  text: string;
  /** 0–1 for a level; null for text only. */
  bar: number | null;
  tone?: "warn" | "danger";
  ms: number;
}
export interface PluginIconState {
  text: string;
  label: string;
}
export interface PluginButtonState {
  label: string;
  on: boolean;
}
/** The notch's own drawings, so that a widget's controls look like the music's. */
export type ControlIcon = "play" | "pause" | "stop" | "next" | "previous";
export interface PluginControl {
  id: string;
  label: string;
  /** null: it shows `text`. */
  icon: ControlIcon | null;
  text: string;
}
export interface PluginCountdown {
  /** When it's over (ms since 1970, as `Date.now()`), and how long it takes in all. */
  end: number;
  total: number;
}
export interface PluginWidgetState {
  /** Empty for the plugin's name. */
  title: string;
  text: string;
  /** 0–1; null for no bar. */
  progress: number | null;
  /** Takes the place of `progress`. */
  countdown: PluginCountdown | null;
  controls: PluginControl[];
  /** In the middle of something: it's the one that is open when the notch opens while no music plays. */
  active: boolean;
}
export const EMPTY_WIDGET: PluginWidgetState = { title: "", text: "", progress: null, countdown: null, controls: [], active: false };

export type PlayerCommand = "toggle" | "next" | "previous";

export type PluginMessage =
  | { type: "started" }
  | { type: "pong" }
  | { type: "popup"; popup: PluginPopup }
  | { type: "icon"; icon: PluginIconState | null }
  | { type: "button"; button: PluginButtonState }
  | { type: "widget"; widget: PluginWidgetState }
  | { type: "media"; command: PlayerCommand }
  | { type: "save"; value: unknown }
  | { type: "program"; value: unknown }
  | { type: "log"; text: string }
  | { type: "error"; text: string }
  | { type: "crash"; text: string; line: number };

export interface Rights {
  granted: readonly Permission[];
  places: readonly Place[];
}

/** One line, without control or direction-changing characters, and no longer than `max`. */
export function cleanText(value: unknown, max: number): string {
  if (typeof value !== "string" && typeof value !== "number") return "";
  const line = String(value)
    .slice(0, max * 4)
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, " ")
    .trim();
  const chars = [...line];
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : line;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const clamp = (v: unknown, min: number, max: number, otherwise: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : otherwise);

const CONTROL_ICONS: readonly unknown[] = ["play", "pause", "stop", "next", "previous"] satisfies ControlIcon[];
/** As many as the music has, without shuffle and repeat. */
const MAX_CONTROLS = 3;

/** What to show in a widget; or, as text, what is wrong with it. */
function readWidget(w: Record<string, unknown>): PluginWidgetState | string {
  let countdown: PluginCountdown | null = null;
  if (isObject(w.countdown)) {
    const { end, total } = w.countdown;
    if (typeof end !== "number" || !Number.isFinite(end) || typeof total !== "number" || !(total > 0)) return "A countdown needs \"end\" and \"total\", in milliseconds";
    // Up to a day, so that the time fits.
    countdown = { end: Math.min(end, Date.now() + 86_400_000), total: Math.min(total, 86_400_000) };
  }
  const list = Array.isArray(w.controls) ? w.controls : [];
  if (list.length > MAX_CONTROLS) return `A widget has room for ${MAX_CONTROLS} controls`;
  const controls: PluginControl[] = [];
  for (const c of list) {
    const id = isObject(c) ? cleanText(c.id, 40) : "";
    if (!id || controls.some((other) => other.id === id)) return "Each control needs an \"id\" of its own";
    const icon = CONTROL_ICONS.includes(c.icon) ? (c.icon as ControlIcon) : null;
    const text = icon ? "" : cleanText(c.text, 4);
    if (!icon && !text) return `The control "${id}" needs an "icon" (${CONTROL_ICONS.join(", ")}) or a "text"`;
    controls.push({ id, icon, text, label: cleanText(c.label, 60) || text || id });
  }
  return {
    title: cleanText(w.title, 40),
    text: cleanText(w.text, 60),
    progress: typeof w.progress === "number" ? clamp(w.progress, 0, 1, 0) : null,
    countdown,
    controls,
    active: w.active === true,
  };
}

/** The message, made safe to use; or, as text, what is wrong with it (for the plugin's log). */
export function readMessage(raw: unknown, rights: Rights): PluginMessage | string {
  let m: unknown;
  try {
    m = JSON.parse(String(raw));
  } catch {
    return "Not a message";
  }
  if (!isObject(m)) return "Not a message";
  const needs = (p: Permission) => (rights.granted.includes(p) ? null : `Not allowed: this needs the "${p}" permission`);
  const belongs = (p: Place) => (rights.places.includes(p) ? null : `Not shown: "places" in plugin.json doesn't list "${p}"`);

  switch (m.type) {
    case "started":
    case "pong":
      return { type: m.type };
    case "popup": {
      const refused = needs("popup");
      if (refused) return refused;
      const p = isObject(m.popup) ? m.popup : { text: m.popup };
      const bar = typeof p.bar === "number" ? clamp(p.bar, 0, 1, 0) : null;
      // Beside a bar there's room for a number, like the volume's.
      const text = cleanText(p.text, bar === null ? 40 : 5);
      if (!text) return "A pop-up needs a text";
      const tone = p.tone === "warn" || p.tone === "danger" ? p.tone : undefined;
      return { type: "popup", popup: { text, bar, tone, ms: clamp(p.seconds, 1, 6, 2) * 1000 } };
    }
    case "icon": {
      const refused = belongs("icon");
      if (refused) return refused;
      if (!isObject(m.icon)) return { type: "icon", icon: null };
      return { type: "icon", icon: { text: cleanText(m.icon.text, 8), label: cleanText(m.icon.label, 60) } };
    }
    case "button": {
      const refused = belongs("button");
      if (refused) return refused;
      const b = isObject(m.button) ? m.button : {};
      return { type: "button", button: { label: cleanText(b.label, 60), on: b.on === true } };
    }
    case "widget": {
      const refused = belongs("widget");
      if (refused) return refused;
      const widget = readWidget(isObject(m.widget) ? m.widget : {});
      return typeof widget === "string" ? widget : { type: "widget", widget };
    }
    case "media": {
      const refused = needs("media.control");
      if (refused) return refused;
      if (m.command !== "toggle" && m.command !== "next" && m.command !== "previous") return 'media() takes "toggle", "next" or "previous"';
      return { type: "media", command: m.command };
    }
    case "save":
      return { type: "save", value: m.value ?? null };
    case "program":
      if (!rights.granted.includes("program")) return 'Not allowed: "program" in plugin.json names none, or the user took back the permission to run it';
      return { type: "program", value: m.value ?? null };
    case "log":
    case "error":
      return { type: m.type, text: cleanText(m.text, 300) };
    case "crash":
      return { type: "crash", text: cleanText(m.text, 300), line: clamp(m.line, 0, 1e6, 0) };
    default:
      return "Unknown message";
  }
}

/** The plugin's settings: what was saved where it still fits the manifest, else the default. */
export function settingValues(settings: readonly PluginSetting[], saved: Record<string, unknown>): Record<string, SettingValue> {
  const value = (s: PluginSetting): SettingValue => {
    const v = saved[s.key];
    switch (s.type) {
      case "switch":
        return typeof v === "boolean" ? v : s.default;
      case "number":
        return clamp(v, s.min, s.max, s.default);
      case "text":
        return typeof v === "string" ? v.slice(0, 200) : s.default;
      case "choice":
        return s.options.some((o) => o.value === v) ? (v as string) : s.default;
    }
  };
  return Object.fromEntries(settings.map((s) => [s.key, value(s)]));
}
