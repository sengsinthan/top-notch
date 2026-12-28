// Mirrors src-tauri/src/plugins.rs (serde camelCase).

export type Permission = "program" | "media.read" | "media.control" | "battery.read" | "popup";
/** Where a plugin may show something, besides pop-ups. */
export type Place = "icon" | "button" | "widget";

export type SettingValue = boolean | number | string;
interface SettingBase {
  key: string;
  label: string;
  hint?: string | null;
}
export type PluginSetting =
  | (SettingBase & { type: "switch"; default: boolean })
  | (SettingBase & { type: "number"; default: number; min: number; max: number; step: number })
  | (SettingBase & { type: "text"; default: string })
  | (SettingBase & { type: "choice"; default: string; options: Array<{ value: string; label: string }> });

export interface Manifest {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  apiVersion: number;
  permissions: Permission[];
  places: Place[];
  /** An SVG path in a 24 × 24 box. */
  icon: string | null;
  settings: PluginSetting[];
  /** The file name of its own program. */
  program: string | null;
}

export interface PluginInfo {
  id: string;
  /** Loaded from a developer's folder, instead of installed. */
  dev: boolean;
  enabled: boolean;
  /** null when it can't be read: `problem` says why. */
  manifest: Manifest | null;
  /** Why it can't run, whether or not it is enabled. */
  problem: string | null;
  granted: Permission[];
  /** As saved, unchecked: `settingValues` makes them fit the manifest. */
  settings: Record<string, unknown>;
  saved: unknown;
  /** Goes up when it must start afresh (updated, reloaded). */
  revision: number;
  running: boolean;
  /** Why it stopped by itself. */
  failure: string | null;
  log: string[];
}

export interface PluginList {
  developer: boolean;
  plugins: PluginInfo[];
}

/** A plugin that was picked, waiting for the user's yes. */
export interface Preview {
  manifest: Manifest;
  dev: boolean;
  /** The version it replaces. */
  replaces: string | null;
  /** Who made the one whose settings and data it would get, if that was someone else. */
  authorBefore: string | null;
  /** Permissions the replaced version didn't ask for. */
  added: Permission[];
}

/** In the words the user reads before installing. */
export const PERMISSIONS: Record<Permission, string> = {
  program: "Run its own program, which can do anything you can on this PC",
  "media.read": "See what's playing: the song, artist, album and player",
  "media.control": "Play, pause and skip songs",
  "battery.read": "See the battery level, and whether it's charging",
  popup: "Show short messages in the notch",
};
