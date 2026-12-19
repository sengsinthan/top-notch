import { describe, expect, it, vi } from "vitest";
import { CHECK_EVERY_MS, isCheckDue } from "../hooks/useAutoUpdate";
import { updateHint } from "../components/notch/SettingsView";
import type { AvailableUpdate, UpdateBackend } from "../services/updateService";
import { createUpdateStore, showsUpdateRow } from "./updateStore";

function backend(result: AvailableUpdate | null | Error): UpdateBackend {
  return {
    currentVersion: async () => "1.3.0",
    check: async () => {
      if (result instanceof Error) throw result;
      return result;
    },
  };
}

function update(install: AvailableUpdate["install"]): AvailableUpdate {
  return { version: "1.3.1", notes: null, install };
}

describe("update store", () => {
  it("offers a newer version", async () => {
    const store = createUpdateStore(backend(update(async () => {})), () => 42);
    await store.getState().check(false);
    expect(store.getState()).toMatchObject({ status: "available", version: "1.3.1", lastChecked: 42 });
  });

  it("says up to date when there is nothing newer", async () => {
    const store = createUpdateStore(backend(null));
    await store.getState().check(true);
    expect(store.getState().status).toBe("upToDate");
  });

  it("stays quiet when a background check fails, but reports a manual one", async () => {
    const store = createUpdateStore(backend(new Error("offline")));
    await store.getState().check(false);
    expect(store.getState().status).toBe("idle");
    await store.getState().check(true);
    expect(store.getState()).toMatchObject({ status: "error", error: "Couldn't check for updates" });
  });

  it("shows download progress, then installing", async () => {
    const seen: Array<[string, number | null]> = [];
    let finish!: () => void;
    const store = createUpdateStore(
      backend(
        update(async (onProgress) => {
          onProgress(0.25);
          await new Promise<void>((r) => (finish = r));
          onProgress(1);
        }),
      ),
    );
    store.subscribe((s) => seen.push([s.status, s.progress]));
    await store.getState().check(false);
    const done = store.getState().install();
    await vi.waitFor(() => expect(store.getState().progress).toBe(0.25));
    expect(store.getState().status).toBe("downloading");
    finish();
    await done;
    expect(store.getState().status).toBe("installing");
  });

  it("checks only the first time Settings opens", async () => {
    const check = vi.fn(async () => null);
    const store = createUpdateStore({ currentVersion: async () => "1.3.0", check });
    store.getState().checkOnFirstOpen();
    await vi.waitFor(() => expect(store.getState().status).toBe("upToDate"));
    store.getState().checkOnFirstOpen();
    store.getState().checkOnFirstOpen();
    expect(check).toHaveBeenCalledOnce();
  });

  it("reports a failed install", async () => {
    const store = createUpdateStore(backend(update(async () => Promise.reject(new Error("bad signature")))));
    await store.getState().check(false);
    await store.getState().install();
    expect(store.getState()).toMatchObject({ status: "available", error: "Update failed. Try again later." });
  });
});

describe("automatic checks", () => {
  it("checks at most once a day", () => {
    expect(isCheckDue(null, 0)).toBe(true);
    expect(isCheckDue(1000, 1000 + CHECK_EVERY_MS - 1)).toBe(false);
    expect(isCheckDue(1000, 1000 + CHECK_EVERY_MS)).toBe(true);
  });
});

describe("update display", () => {
  it("shows the Updates row only when there is something to install", () => {
    expect(showsUpdateRow("idle")).toBe(false);
    expect(showsUpdateRow("upToDate")).toBe(false);
    expect(showsUpdateRow("error")).toBe(false);
    expect(showsUpdateRow("available")).toBe(true);
    expect(showsUpdateRow("installing")).toBe(true);
  });

  const base = { version: null, progress: null, error: null, lastChecked: null };
  it("describes each state", () => {
    expect(updateHint({ ...base, status: "available", version: "1.3.1" })).toBe("Version 1.3.1 is ready to install");
    expect(updateHint({ ...base, status: "available", version: "1.3.1", error: "Update failed. Try again later." })).toBe(
      "Update failed. Try again later.",
    );
    expect(updateHint({ ...base, status: "downloading", progress: 0.42 })).toBe("Downloading… 42%");
    expect(updateHint({ ...base, status: "downloading" })).toBe("Downloading…");
  });
});
