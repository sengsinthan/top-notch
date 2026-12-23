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
      appError("set_notch_size failed", e);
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
      appError("set_notch_display failed", e);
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
    appError("set_hit_rect failed", e);
  });
}

/** Pointer entered/left the pill (native; DOM hover is unreliable while click-through). */
export async function onHover(cb: (inside: boolean) => void): Promise<UnlistenFn> {
  if (!inTauri) return () => {};
  return listen<boolean>("notch://hover", (e) => cb(e.payload));
}

/**
 * Watches for windows under the collapsed pill, `width` wide and down to `bottom`
 * (logical px): see `onOverWindow` and `onTopEdge`. A width of 0 stops that.
 */
export function watchOverWindow(width: number, bottom: number): void {
  if (!inTauri) return;
  invoke("watch_over_window", { width, bottom }).catch((e) => appError("watch_over_window failed", e));
}

/** The collapsed pill would cover the top of another app's window (a maximised one, usually), or no longer. */
export async function onOverWindow(cb: (over: boolean) => void): Promise<UnlistenFn> {
  if (!inTauri) return () => {};
  return listen<boolean>("notch://over-window", (e) => cb(e.payload));
}

/** The pointer rests at the top of the screen, where the collapsed pill belongs, or has left. */
export async function onTopEdge(cb: (resting: boolean) => void): Promise<UnlistenFn> {
  if (!inTauri) return () => {};
  return listen<boolean>("notch://top-edge", (e) => cb(e.payload));
}

/** The user asked to see the notch: the tray icon, or starting Top Notch again. */
export async function onShow(cb: () => void): Promise<UnlistenFn> {
  if (!inTauri) return () => {};
  return listen("notch://show", () => cb());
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

/**
 * Registers the system-wide shortcuts (none when `enabled` is false). Returns the
 * bindings that couldn't be registered, as written: another app already uses them.
 */
export async function setHotkeys(enabled: boolean, bindings: Record<HotkeyAction, string>): Promise<string[]> {
  if (!inTauri) return [];
  const list = (Object.keys(bindings) as HotkeyAction[]).map((action) => ({ action, keys: bindings[action] }));
  return invoke<string[]>("set_hotkeys", { enabled, bindings: list });
}

export type HotkeyAction = "toggle" | "next" | "previous" | "volumeUp" | "volumeDown" | "notch" | "micMute";

/** A system-wide shortcut was pressed (works while another app has focus). */
export async function onHotkey(cb: (action: HotkeyAction) => void): Promise<UnlistenFn> {
  if (!inTauri) return () => {};
  return listen<HotkeyAction>("notch://hotkey", (e) => cb(e.payload));
}

/** Gives the notch keyboard focus (so Esc works and clicking elsewhere collapses it). */
export async function focusNotch(): Promise<void> {
  if (inTauri) await invoke("focus_notch");
}

export interface SystemVolume {
  /** 0–1 */
  level: number;
  muted: boolean;
}

export interface LockKeyChange {
  key: "capsLock" | "numLock";
  on: boolean;
}

/** Writes a line to the app's log file (%LOCALAPPDATA%\com.topnotch.player\logs). */
export function appLog(message: string): void {
  if (!inTauri) {
    console.info("[app log]", message);
    return;
  }
  invoke("log_event", { message, error: false }).catch(() => undefined);
}

/** The same failure again and again (e.g. for every frame of an animation) is logged once in this time. */
const REPEAT_MS = 10_000;
let lastError = { message: "", at: -Infinity };

/** Reports a failure: in the console and, as an error, in the app's log file. */
export function appError(what: string, error: unknown): void {
  console.error(what, error);
  if (!inTauri) return;
  const message = `${what}: ${String(error)}`;
  const at = performance.now();
  if (message === lastError.message && at - lastError.at < REPEAT_MS) return;
  lastError = { message, at };
  invoke("log_event", { message, error: true }).catch(() => undefined);
}

/** Opens the GitHub release notes for a version in the browser. */
export async function openReleaseNotes(version: string): Promise<void> {
  if (!inTauri) {
    window.open(`https://github.com/sengsinthan/top-notch/releases/tag/v${version}`, "_blank", "noopener");
    return;
  }
  await invoke("open_release_notes", { version });
}

/** Turns the Caps Lock / Num Lock watcher on or off (it starts off). */
export async function watchLockKeys(on: boolean): Promise<void> {
  if (inTauri) await invoke("watch_lock_keys", { on });
}

/** Caps Lock or Num Lock was turned on or off (while watched). */
export async function onLockKey(cb: (c: LockKeyChange) => void): Promise<UnlistenFn> {
  if (!inTauri) return () => {};
  return listen<LockKeyChange>("system://lock-key", (e) => cb(e.payload));
}

/** The system (default output device) volume or mute changed. */
export async function onSystemVolume(cb: (v: SystemVolume) => void): Promise<UnlistenFn> {
  if (!inTauri) return () => {};
  return listen<SystemVolume>("system://volume", (e) => cb(e.payload));
}

/** The output device in use disconnected (headphones, usually). */
export async function onOutputLost(cb: () => void): Promise<UnlistenFn> {
  if (!inTauri) return () => {};
  return listen("system://output-lost", () => cb());
}

export type BatteryKind = "pluggedIn" | "unplugged" | "low" | "critical" | "full";

/** Mirrors src-tauri/src/system_status.rs. */
export interface BatteryAlert {
  kind: BatteryKind;
  percent: number;
  pluggedIn: boolean;
}

export interface SystemStatus {
  /** null on a PC without a battery. */
  battery: { percent: number; pluggedIn: boolean } | null;
  /** Windows' Do Not Disturb; null when it can't be read. */
  windowsDnd: boolean | null;
}

/** Battery and Windows Do Not Disturb right now. In a browser (`pnpm dev`): a made-up laptop. */
export async function getSystemStatus(): Promise<SystemStatus> {
  if (!inTauri) return { battery: { percent: 64, pluggedIn: false }, windowsDnd: false };
  return invoke<SystemStatus>("system_status");
}

/** Plugged in, unplugged, low, very low or fully charged. */
export async function onBattery(cb: (a: BatteryAlert) => void): Promise<UnlistenFn> {
  if (!inTauri) return () => {};
  return listen<BatteryAlert>("system://battery", (e) => cb(e.payload));
}

/** Windows' Do Not Disturb was turned on or off. */
export async function onWindowsDnd(cb: (on: boolean) => void): Promise<UnlistenFn> {
  if (!inTauri) return () => {};
  return listen<boolean>("system://dnd", (e) => cb(e.payload));
}

/** Mirrors MicState in src-tauri/src/system_volume.rs: the default microphone. */
export interface MicState {
  /** False when there is no microphone. */
  present: boolean;
  muted: boolean;
}

/** In a browser (`pnpm dev`): a made-up microphone that mutes and unmutes. */
let devMic: MicState = { present: true, muted: false };

/** The default microphone's mute right now. */
export async function getMicState(): Promise<MicState> {
  if (!inTauri) return devMic;
  return invoke<MicState>("mic_state");
}

/** Mutes or unmutes every microphone; returns the default microphone's state afterwards. */
export async function setMicMute(muted: boolean): Promise<MicState> {
  if (!inTauri) return (devMic = { ...devMic, muted });
  return invoke<MicState>("set_mic_mute", { muted });
}

/** The default microphone was muted or unmuted (from anywhere), plugged in or removed. */
export async function onMic(cb: (m: MicState) => void): Promise<UnlistenFn> {
  if (!inTauri) return () => {};
  return listen<MicState>("system://mic", (e) => cb(e.payload));
}

/** Mirrors InUse in src-tauri/src/privacy.rs: apps using each device now, by name. */
export interface InUse {
  microphone: string[];
  camera: string[];
}

let privacyQueue: Promise<unknown> = Promise.resolve();

/**
 * Turns the microphone and camera watcher on or off (it starts off). Returns the
 * apps using them now (none when turned off); `onPrivacy` reports changes from there.
 * One at a time, so turning it off can't overtake turning it on.
 */
export function watchPrivacy(on: boolean): Promise<InUse> {
  if (!inTauri) return Promise.resolve({ microphone: [], camera: [] });
  const run = () => invoke<InUse>("watch_privacy", { on });
  const p = privacyQueue.then(run, run);
  privacyQueue = p;
  return p;
}

/** An app started or stopped using the microphone or camera (while watched). */
export async function onPrivacy(cb: (u: InUse) => void): Promise<UnlistenFn> {
  if (!inTauri) return () => {};
  return listen<InUse>("system://privacy", (e) => cb(e.payload));
}
