import { create } from "zustand";
import { getUpdateBackend, type AvailableUpdate, type UpdateBackend } from "../services/updateService";
import { appLog } from "../services/windowService";

export type UpdateStatus = "idle" | "checking" | "upToDate" | "available" | "downloading" | "installing" | "error";

/** Opening Settings checks again when the last attempt is at least this old. */
export const OPEN_RECHECK_MS = 60 * 60 * 1000;

/** Settings shows the Updates row only while there is a new version to install (or installing it). */
export function showsUpdateRow(status: UpdateStatus): boolean {
  return status === "available" || status === "downloading" || status === "installing";
}

export interface UpdateStore {
  status: UpdateStatus;
  /** The running version, once known. */
  currentVersion: string | null;
  /** The newer version on offer. */
  version: string | null;
  /** Download progress 0–1, null when the size is unknown. */
  progress: number | null;
  /** A failed check (status "error") or a failed install (status back to "available"). */
  error: string | null;
  /** When the last successful check finished (ms since epoch). */
  lastChecked: number | null;
  /** When the last check started, successful or not. */
  lastAttempt: number | null;
  /** The last check failed (e.g. offline): retried soon instead of the next day. */
  lastFailed: boolean;
  /**
   * Looks for a newer release. A background check (`manual` false) stays
   * quiet when it fails, so being offline never shows an error.
   */
  check(manual: boolean): Promise<void>;
  /** Downloads and installs the update found by `check`; the app then restarts. */
  install(): Promise<void>;
  /** Reads the running version (for Settings). */
  loadVersion(): void;
  /** A quiet check when Settings opens, unless one was tried in the last hour. */
  checkOnOpen(): void;
}

export function createUpdateStore(
  backend: UpdateBackend,
  now: () => number = Date.now,
  log: (message: string) => void = appLog,
) {
  let pending: AvailableUpdate | null = null;

  return create<UpdateStore>((set, get) => ({
    status: "idle",
    currentVersion: null,
    version: null,
    progress: null,
    error: null,
    lastChecked: null,
    lastAttempt: null,
    lastFailed: false,

    async check(manual) {
      const { status } = get();
      if (status === "checking" || status === "downloading" || status === "installing") return;
      get().loadVersion();
      const kind = manual ? "manual" : "background";
      set({ status: "checking", error: null, lastAttempt: now() });
      try {
        pending = await backend.check();
        set({
          status: pending ? "available" : "upToDate",
          version: pending?.version ?? null,
          lastChecked: now(),
          lastFailed: false,
        });
        log(pending ? `update check (${kind}): ${pending.version} available` : `update check (${kind}): up to date`);
      } catch (e) {
        console.warn("update check failed", e);
        log(`update check (${kind}) failed: ${String(e)}`);
        set({ lastFailed: true });
        // An update already found stays on offer; otherwise a quiet failure returns to idle.
        if (!manual) set({ status: pending ? "available" : "idle" });
        else set({ status: "error", error: "Couldn't check for updates" });
      }
    },

    checkOnOpen() {
      const { status, lastAttempt } = get();
      if (status === "available") return;
      if (lastAttempt !== null && now() - lastAttempt < OPEN_RECHECK_MS) return;
      void get().check(false);
    },

    loadVersion() {
      if (get().currentVersion !== null) return;
      backend.currentVersion().then((v) => set({ currentVersion: v }), () => undefined);
    },

    async install() {
      if (!pending || get().status !== "available") return;
      set({ status: "downloading", progress: 0, error: null });
      log(`installing update ${pending.version}`);
      try {
        await pending.install((fraction) => {
          set(fraction !== null && fraction >= 1 ? { status: "installing", progress: 1 } : { progress: fraction });
        });
        // On Windows the installer takes over and the app exits; reaching here means it didn't.
        set({ status: "installing", progress: 1 });
      } catch (e) {
        console.error("update install failed", e);
        log(`update install failed: ${String(e)}`);
        // Keep the update on offer, so Update can be tried again.
        set({ status: "available", progress: null, error: "Update failed. Try again later." });
      }
    },
  }));
}

export const useUpdateStore = createUpdateStore(getUpdateBackend());
