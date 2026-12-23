import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { Artwork, MediaCommand, MediaSnapshot, MediaState } from "../types/media";

export interface MediaBackend {
  snapshot(): Promise<MediaSnapshot>;
  command(command: MediaCommand): Promise<boolean>;
  selectSession(sessionId: string | null): Promise<void>;
  /** Apps (names from `MediaState.apps`) the notch never shows or controls. */
  setIgnored(apps: string[]): Promise<void>;
  /** Reads, or with `level` sets, the session app's volume (0–1); null when it has no audio. */
  volume(sessionId: string, level?: number): Promise<number | null>;
  /** Brings the window of the player shown to the front; false when that didn't work. */
  openPlayer(): Promise<boolean>;
  onState(cb: (state: MediaState) => void): Promise<UnlistenFn>;
  onArtwork(cb: (artwork: Artwork) => void): Promise<UnlistenFn>;
}

const tauriBackend: MediaBackend = {
  snapshot: () => invoke<MediaSnapshot>("media_snapshot"),
  command: (command) => invoke<boolean>("media_command", { command }),
  selectSession: (sessionId) => invoke("media_select_session", { sessionId }),
  setIgnored: (apps) => invoke("media_set_ignored", { apps }),
  volume: (sessionId, level) => invoke<number | null>("media_volume", { sessionId, level: level ?? null }),
  openPlayer: () => invoke<boolean>("media_open_player"),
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
