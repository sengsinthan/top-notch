import { invoke, isTauri } from "@tauri-apps/api/core";
import { openReleaseNotes } from "./windowService";

export interface AvailableUpdate {
  version: string;
  notes: string | null;
  /** This is the portable copy, which can't replace itself: `install` opens the release page, to download it from. */
  portable: boolean;
  /** Downloads the update, then installs it: the app closes and the installer restarts it. */
  install(onProgress: (fraction: number | null) => void): Promise<void>;
}

export interface UpdateBackend {
  /** The running app's version. */
  currentVersion(): Promise<string>;
  /** Asks GitHub for a newer release; null when this is the latest. */
  check(): Promise<AvailableUpdate | null>;
}

const tauriBackend: UpdateBackend = {
  async currentVersion() {
    const { getVersion } = await import("@tauri-apps/api/app");
    return getVersion();
  },
  async check() {
    const { check } = await import("@tauri-apps/plugin-updater");
    const update = await check();
    if (!update) return null;
    const portable = await invoke<boolean>("is_portable");
    return {
      version: update.version,
      notes: update.body ?? null,
      portable,
      async install(onProgress) {
        if (portable) return openReleaseNotes(update.version);
        let total: number | null = null;
        let done = 0;
        await update.downloadAndInstall((e) => {
          if (e.event === "Started") {
            total = e.data.contentLength ?? null;
            onProgress(total ? 0 : null);
          } else if (e.event === "Progress") {
            done += e.data.chunkLength;
            onProgress(total ? Math.min(1, done / total) : null);
          } else {
            onProgress(1);
          }
        });
      },
    };
  },
};

/**
 * DEV-ONLY, in a plain browser (`pnpm dev`): add `?mockUpdate` to the URL to
 * pretend 9.9.9 is available, so the update UI can be seen without a release
 * (with `&portable`, as the portable copy shows it).
 * `?mockVersion=1.4.0` sets the running version (e.g. to see "What's new").
 */
const mockBackend: UpdateBackend = {
  currentVersion: async () => new URLSearchParams(location.search).get("mockVersion") ?? "dev",
  async check() {
    await new Promise((r) => setTimeout(r, 600));
    const params = new URLSearchParams(location.search);
    if (!params.has("mockUpdate")) return null;
    const portable = params.has("portable");
    return {
      version: "9.9.9",
      notes: "Mock update",
      portable,
      async install(onProgress) {
        if (portable) return openReleaseNotes("9.9.9");
        for (let i = 0; i <= 10; i++) {
          onProgress(i / 10);
          await new Promise((r) => setTimeout(r, 250));
        }
      },
    };
  },
};

export function getUpdateBackend(): UpdateBackend {
  return !isTauri() && import.meta.env.DEV ? mockBackend : tauriBackend;
}
