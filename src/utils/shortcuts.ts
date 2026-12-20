import type { HotkeyAction } from "../services/windowService";

/**
 * A binding is written "Ctrl+Alt+Space": modifiers in a fixed order (Ctrl,
 * Alt, Shift, Win), then the key as `KeyboardEvent.code` ("KeyN", "ArrowUp").
 * Rust parses the same format (src-tauri/src/hotkeys.rs). "" = not set.
 */
export type Bindings = Record<HotkeyAction, string>;

export const SHORTCUT_ACTIONS: Array<{ action: HotkeyAction; label: string }> = [
  { action: "toggle", label: "Play / pause" },
  { action: "previous", label: "Previous track" },
  { action: "next", label: "Next track" },
  { action: "volumeUp", label: "Player volume up" },
  { action: "volumeDown", label: "Player volume down" },
  { action: "notch", label: "Open / close the notch" },
  { action: "micMute", label: "Mute / unmute microphone" },
];

export const DEFAULT_BINDINGS: Bindings = {
  toggle: "Ctrl+Alt+Space",
  previous: "Ctrl+Alt+ArrowLeft",
  next: "Ctrl+Alt+ArrowRight",
  volumeUp: "Ctrl+Alt+ArrowUp",
  volumeDown: "Ctrl+Alt+ArrowDown",
  notch: "Ctrl+Alt+KeyN",
  micMute: "Ctrl+Alt+KeyM",
};

const MODIFIER_CODES = /^(Control|Alt|Shift|Meta|OS)(Left|Right)?$/;
/** Keys a shortcut may use: letters, digits, F-keys, arrows and a few others. */
const ALLOWED_KEY = /^(Key[A-Z]|Digit[0-9]|F([1-9]|1[0-9]|2[0-4])|Arrow(Up|Down|Left|Right)|Space|Enter|Tab|Home|End|PageUp|PageDown|Insert|Delete|Backspace|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash|Backquote|Numpad[0-9]|MediaPlayPause|MediaTrackNext|MediaTrackPrevious)$/;

export interface KeyLike {
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

/**
 * The binding a key press makes while recording:
 * - a string: a complete, allowed combination;
 * - "wait": only modifiers so far (keep listening);
 * - "invalid": a key without Ctrl, Alt or Win, or one that can't be used.
 */
export function comboFromEvent(e: KeyLike): string | "wait" | "invalid" {
  if (MODIFIER_CODES.test(e.code)) return "wait";
  if (!(e.ctrlKey || e.altKey || e.metaKey) || !ALLOWED_KEY.test(e.code)) return "invalid";
  const mods = [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Win"].filter(Boolean);
  return [...mods, e.code].join("+");
}

const GLYPHS: Record<string, string> = {
  ArrowLeft: "←",
  ArrowRight: "→",
  ArrowUp: "↑",
  ArrowDown: "↓",
  Minus: "-",
  Equal: "=",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Backquote: "`",
  PageUp: "Page Up",
  PageDown: "Page Down",
  MediaPlayPause: "Play/Pause",
  MediaTrackNext: "Next track",
  MediaTrackPrevious: "Previous track",
};

/** "Ctrl+Alt+KeyN" → ["Ctrl", "Alt", "N"], for key caps. */
export function keyCaps(binding: string): string[] {
  if (!binding) return [];
  return binding.split("+").map((part) => {
    if (GLYPHS[part]) return GLYPHS[part];
    const m = /^(?:Key|Digit|Numpad)(.+)$/.exec(part);
    return m ? m[1] : part;
  });
}

/** Readable form, for labels: "Ctrl + Alt + N". */
export function bindingText(binding: string): string {
  return binding ? keyCaps(binding).join(" + ") : "Not set";
}

/** The other action already using `binding`, if any. */
export function boundElsewhere(bindings: Bindings, action: HotkeyAction, binding: string): HotkeyAction | null {
  if (!binding) return null;
  const hit = SHORTCUT_ACTIONS.find((a) => a.action !== action && bindings[a.action] === binding);
  return hit ? hit.action : null;
}

/** Saved bindings, cleaned: unknown or wrong-typed entries fall back to the defaults. */
export function cleanBindings(saved: unknown): Bindings {
  const out = { ...DEFAULT_BINDINGS };
  if (!saved || typeof saved !== "object") return out;
  for (const { action } of SHORTCUT_ACTIONS) {
    const v = (saved as Record<string, unknown>)[action];
    if (typeof v === "string") out[action] = v;
  }
  return out;
}

export function isDefault(bindings: Bindings): boolean {
  return SHORTCUT_ACTIONS.every(({ action }) => bindings[action] === DEFAULT_BINDINGS[action]);
}
