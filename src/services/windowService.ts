import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

const inTauri = isTauri();
let last = "";
let queue: Promise<unknown> = Promise.resolve();

/**
 * Resizes the native window (logical px), kept at the top centre by Rust.
 * Calls are serialized so sizes are applied in the order they were requested.
 */
export function setWindowSize(width: number, height: number): Promise<void> {
  const w = Math.ceil(width);
  const h = Math.ceil(height);
  const key = `${w}x${h}`;
  const run = async () => {
    if (!inTauri || key === last) return;
    last = key;
    try {
      await invoke("set_notch_size", { width: w, height: h });
    } catch (e) {
      last = "";
      console.error("set_notch_size failed", e);
    }
  };
  const p = queue.then(run, run);
  queue = p;
  return p;
}

/**
 * Chooses the notch's monitor: "primary", "cursor" (follow the mouse) or an id
 * from `listDisplays`. Queued with `setWindowSize` so the monitor is known
 * before the window is first placed.
 */
export function setDisplay(choice: string): Promise<void> {
  const run = async () => {
    if (!inTauri) return;
    try {
      await invoke("set_notch_display", { choice });
    } catch (e) {
      console.error("set_notch_display failed", e);
    }
  };
  const p = queue.then(run, run);
  queue = p;
  return p;
}

export interface DisplayInfo {
  id: string;
  /** e.g. "Display 2 · 2560×1440". */
  label: string;
  primary: boolean;
}

/** Connected monitors, left to right. */
export async function listDisplays(): Promise<DisplayInfo[]> {
  if (!inTauri) return [];
  return invoke<DisplayInfo[]>("list_displays");
}

let lastHit = "";

/** Tells Rust where the pill is (logical px, relative to the window) for click-through hit-testing. */
export function setHitRect(x: number, y: number, width: number, height: number): void {
  if (!inTauri) return;
  const r = [x, y, width, height].map((v) => Math.round(v * 10) / 10);
  const key = r.join(",");
  if (key === lastHit) return;
  lastHit = key;
  invoke("set_hit_rect", { x: r[0], y: r[1], width: r[2], height: r[3] }).catch((e) => {
    lastHit = "";
    console.error("set_hit_rect failed", e);
  });
}

/** Pointer entered/left the pill (native; DOM hover is unreliable while click-through). */
export async function onHover(cb: (inside: boolean) => void): Promise<UnlistenFn> {
  if (!inTauri) return () => {};
  return listen<boolean>("notch://hover", (e) => cb(e.payload));
}

/** A full-screen app came to the front / went away (the native side hides the window). */
export async function onFullscreen(cb: (fullscreen: boolean) => void): Promise<UnlistenFn> {
  if (!inTauri) return () => {};
  return listen<boolean>("notch://fullscreen", (e) => cb(e.payload));
}

export async function notifyReady(): Promise<void> {
  if (inTauri) await invoke("notch_ready");
}

export async function hideNotch(): Promise<void> {
  if (inTauri) await invoke("hide_notch");
}

export async function quitApp(): Promise<void> {
  if (inTauri) await invoke("quit_app");
}

export async function onFocusChanged(cb: (focused: boolean) => void): Promise<UnlistenFn> {
  if (!inTauri) return () => {};
  return getCurrentWindow().onFocusChanged((e) => cb(e.payload));
}

export async function onOpenSettings(cb: () => void): Promise<UnlistenFn> {
  if (!inTauri) return () => {};
  return listen("notch://open-settings", () => cb());
}

export async function getAutostart(): Promise<boolean> {
  if (!inTauri) return false;
  const { isEnabled } = await import("@tauri-apps/plugin-autostart");
  return isEnabled();
}

export async function setAutostart(enabled: boolean): Promise<void> {
  if (!inTauri) return;
  const { enable, disable } = await import("@tauri-apps/plugin-autostart");
  await (enabled ? enable() : disable());
}
