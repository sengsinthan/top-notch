import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => true, invoke }));

import { appError, appLog, watchPrivacy } from "./windowService";

beforeEach(() => {
  invoke.mockReset().mockResolvedValue(undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("the app's log", () => {
  it("gets failures as errors, and other lines not", () => {
    appError("set_hotkeys failed", new Error("no window"));
    appLog("update check: up to date");
    expect(invoke.mock.calls).toEqual([
      ["log_event", { message: "set_hotkeys failed: Error: no window", error: true }],
      ["log_event", { message: "update check: up to date", error: false }],
    ]);
    expect(console.error).toHaveBeenCalledOnce();
  });

  it("isn't flooded by the same failure", () => {
    const now = vi.spyOn(performance, "now").mockReturnValue(1_000_000);
    const failed = () => appError("set_hit_rect failed", "invalid hit rect");
    failed();
    failed();
    expect(invoke).toHaveBeenCalledTimes(1);
    appError("shelf_open failed", "no shelf");
    expect(invoke).toHaveBeenCalledTimes(2);
    failed();
    expect(invoke).toHaveBeenCalledTimes(3);
    now.mockReturnValue(1_010_000);
    failed();
    expect(invoke).toHaveBeenCalledTimes(4);
    now.mockRestore();
  });
});

describe("watchPrivacy", () => {
  it("turns the watcher on and off in the order asked, also after a failure", async () => {
    const answers: Array<{ on: boolean; settle(ok: boolean): void }> = [];
    invoke.mockImplementation(
      (_cmd: string, { on }: { on: boolean }) =>
        new Promise((resolve, reject) => {
          answers.push({ on, settle: (ok) => (ok ? resolve({ microphone: [], camera: [] }) : reject("failed")) });
        }),
    );
    const on = watchPrivacy(true);
    const off = watchPrivacy(false);
    await vi.waitFor(() => expect(answers.length).toBe(1));
    expect(answers[0].on).toBe(true);
    answers[0].settle(false);
    await expect(on).rejects.toBe("failed");
    await vi.waitFor(() => expect(answers.length).toBe(2));
    expect(answers[1].on).toBe(false);
    answers[1].settle(true);
    await expect(off).resolves.toEqual({ microphone: [], camera: [] });
  });
});
