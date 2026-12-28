import { isTauri } from "@tauri-apps/api/core";
import { emit, listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { Arrangement } from "../utils/arrangement";

// From the Customise window to the notch, which owns the settings.
const EVENT = "notch://arrange";
const inTauri = isTauri();
/** In a browser (`pnpm dev`): between two tabs, one of them opened with #plugins. */
const channel = inTauri ? null : new BroadcastChannel(EVENT);

export type Arrangements = Record<"widgets" | "buttons" | "icons", Arrangement>;

export async function sendArrangement(change: Partial<Arrangements>): Promise<void> {
  if (channel) channel.postMessage(change);
  else await emit(EVENT, change);
}

export async function onArrangement(cb: (change: Partial<Arrangements>) => void): Promise<UnlistenFn> {
  if (!channel) return listen<Partial<Arrangements>>(EVENT, (e) => cb(e.payload));
  const onMessage = (e: MessageEvent) => cb(e.data);
  channel.addEventListener("message", onMessage);
  return () => channel.removeEventListener("message", onMessage);
}
