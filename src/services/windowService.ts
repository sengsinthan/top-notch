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
