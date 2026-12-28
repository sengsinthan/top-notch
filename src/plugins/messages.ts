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
export type PlayerCommand = "toggle" | "next" | "previous";

export type PluginMessage =
  | { type: "started" }
  | { type: "pong" }
  | { type: "popup"; popup: PluginPopup }
  | { type: "icon"; icon: PluginIconState | null }
  | { type: "button"; button: PluginButtonState }
  | { type: "media"; command: PlayerCommand }
  | { type: "save"; value: unknown }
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
    case "media": {
      const refused = needs("media.control");
      if (refused) return refused;
      if (m.command !== "toggle" && m.command !== "next" && m.command !== "previous") return 'media() takes "toggle", "next" or "previous"';
      return { type: "media", command: m.command };
    }
    case "save":
      return { type: "save", value: m.value ?? null };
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
