import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { appError } from "./windowService";

const inTauri = isTauri();

/** A file on the shelf (Rust owns the list; commands name items by id). */
export interface ShelfItem {
  id: number;
  name: string;
  path: string;
  isDir: boolean;
  /** Thumbnail or icon as a PNG data URL; null until loaded (or when there is none). */
  icon: string | null;
}

/** Files being dragged over the notch from another app. */
export type FileDrag = { type: "enter"; files: number } | { type: "leave" } | { type: "drop"; files: number };

export async function getShelfItems(): Promise<ShelfItem[]> {
  if (!inTauri) return [];
  return invoke<ShelfItem[]>("shelf_items");
}

export async function onShelfItems(cb: (items: ShelfItem[]) => void): Promise<UnlistenFn> {
  if (!inTauri) return () => {};
  return listen<ShelfItem[]>("shelf://items", (e) => cb(e.payload));
}

/**
 * Files dragged over and dropped on the window (dropped files are added to the
 * shelf by Rust). Drags of anything but files (text, links) are left out.
 */
export async function onFileDrag(cb: (e: FileDrag) => void): Promise<UnlistenFn> {
  if (!inTauri) return () => {};
  return getCurrentWebview().onDragDropEvent(({ payload: p }) => {
    if (p.type === "enter" && p.paths.length > 0) cb({ type: "enter", files: p.paths.length });
    else if (p.type === "leave") cb({ type: "leave" });
    else if (p.type === "drop") cb({ type: "drop", files: p.paths.length });
  });
}

function call(cmd: string, args: Record<string, unknown>): void {
  if (!inTauri) return;
  invoke(cmd, args).catch((e) => appError(`${cmd} failed`, e));
}

/** Off, Rust ignores dropped files; the ones on the shelf are kept. (It starts on.) */
export const setShelfEnabled = (on: boolean) => call("shelf_set_enabled", { on });
export const removeShelfItem = (id: number) => call("shelf_remove", { id });
export const clearShelf = () => call("shelf_clear", {});
export const openShelfItem = (id: number) => call("shelf_open", { id });
export const revealShelfItem = (id: number) => call("shelf_reveal", { id });

/** Drags items out of the notch (call while the mouse button is held); resolves when they are dropped. */
export async function dragShelfItems(ids: number[]): Promise<boolean> {
  if (!inTauri) return false;
  try {
    return await invoke<boolean>("shelf_drag_out", { ids });
  } catch (e) {
    appError("shelf_drag_out failed", e);
    return false;
  }
}
