import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { Artwork, MediaCommand, MediaSnapshot, MediaState } from "../types/media";

export interface MediaBackend {
  snapshot(): Promise<MediaSnapshot>;
  command(command: MediaCommand): Promise<boolean>;
  selectSession(sessionId: string | null): Promise<void>;
  onState(cb: (state: MediaState) => void): Promise<UnlistenFn>;
  onArtwork(cb: (artwork: Artwork) => void): Promise<UnlistenFn>;
}

const tauriBackend: MediaBackend = {
  snapshot: () => invoke<MediaSnapshot>("media_snapshot"),
  command: (command) => invoke<boolean>("media_command", { command }),
  selectSession: (sessionId) => invoke("media_select_session", { sessionId }),
  onState: (cb) => listen<MediaState>("media://state", (e) => cb(e.payload)),
  onArtwork: (cb) => listen<Artwork>("media://artwork", (e) => cb(e.payload)),
};

let backend: Promise<MediaBackend> | null = null;

/**
 * The real Windows backend inside Tauri. In a plain browser during
 * `pnpm dev` a mock is loaded instead (UI development only; it is never
 * part of the production bundle).
 */
export function getMediaBackend(): Promise<MediaBackend> {
  if (!backend) {
    if (!isTauri() && import.meta.env.DEV) {
      backend = import("./mockMedia").then((m) => m.mockBackend);
    } else {
      backend = Promise.resolve(tauriBackend);
    }
  }
  return backend;
}
