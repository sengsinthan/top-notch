import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { PlayerCommand } from "../plugins/messages";
import type { Permission, PluginList, Preview, SettingValue } from "../plugins/types";
import { appError } from "./windowService";

// Rust owns the plugins (src-tauri/src/plugins.rs). In a browser (`pnpm dev`) there are none.
const inTauri = isTauri();

export async function getPlugins(): Promise<PluginList> {
  if (!inTauri) return { developer: false, plugins: [] };
  return invoke<PluginList>("plugins_list");
}

/** One was installed, removed, switched, restarted, or its permissions or settings changed. */
export async function onPluginsChanged(cb: () => void): Promise<UnlistenFn> {
  if (!inTauri) return () => {};
  return listen("plugins://changed", () => cb());
}

/** One started or stopped running, or wrote to its log. */
export async function onPluginStatus(cb: () => void): Promise<UnlistenFn> {
  if (!inTauri) return () => {};
  return listen("plugins://status", () => cb());
}

/** From a plugin's own program: a message, or that it ended (with the reason, if something was wrong). */
export type FromProgram = { id: string; revision: number } & ({ message: unknown } | { ended: string | null });

export async function onPluginProgram(cb: (e: FromProgram) => void): Promise<UnlistenFn> {
  if (!inTauri) return () => {};
  return listen<FromProgram>("plugins://program", (e) => cb(e.payload));
}

/** Rejects with a text for the user. */
async function ask<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!inTauri) throw "Plugins only work in the app";
  return invoke<T>(cmd, args);
}

/** Opens Windows' dialog; null when cancelled. "dev" loads a folder in place. */
export const pickPlugin = (kind: "file" | "folder" | "dev") => ask<Preview | null>("plugin_pick", { kind });
/** Installs what `pickPlugin` returned last. */
export const installPlugin = () => ask<string>("plugin_install");
export const uninstallPlugin = (id: string, keepData: boolean) => ask<void>("plugin_uninstall", { id, keepData });
export const setPluginEnabled = (id: string, on: boolean) => ask<void>("plugin_set_enabled", { id, on });
export const setPluginPermission = (id: string, permission: Permission, on: boolean) => ask<void>("plugin_set_permission", { id, permission, on });
export const setPluginSettings = (id: string, settings: Record<string, SettingValue>) => ask<void>("plugin_set_settings", { id, settings });
export const restartPlugin = (id: string) => ask<void>("plugin_restart", { id });
export const openPluginFolder = (id: string) => ask<void>("plugin_open_folder", { id });
export const setDeveloperMode = (on: boolean) => ask<void>("plugins_set_developer", { on });
export const getPluginCode = (id: string) => ask<string>("plugin_code", { id });
export const startPluginProgram = (id: string, revision: number) => ask<void>("plugin_program_start", { id, revision });
export const sendPluginProgram = (id: string, message: unknown) => ask<void>("plugin_program_send", { id, message });

function call(cmd: string, args: Record<string, unknown> = {}): void {
  if (!inTauri) return;
  invoke(cmd, args).catch((e) => appError(`${cmd} failed`, e));
}

/** Opens the Customise window (Settings → General → Customise). */
export const openCustomise = () => call("open_plugins");
export const reportPlugin = (id: string, revision: number, running: boolean, failure: string | null) => call("plugin_report", { id, revision, running, failure });
export const logPlugin = (id: string, lines: string[]) => call("plugin_log", { id, lines });
export const savePlugin = (id: string, value: unknown) => call("plugin_save", { id, value });
export const pluginMedia = (id: string, command: PlayerCommand) => call("plugin_media", { id, command });
