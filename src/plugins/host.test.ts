import { beforeEach, describe, expect, it, vi } from "vitest";
import { PluginHost, type HostBackend } from "./host";
import type { RunnerEvents } from "./runner";
import type { PluginInfo } from "./types";

const plugin = (over: Partial<PluginInfo> = {}): PluginInfo => ({
  id: "a.b",
  dev: false,
  enabled: true,
  manifest: { id: "a.b", name: "A", version: "1.0.0", description: "", author: "", apiVersion: 1, permissions: ["media.read"], places: [], icon: null, settings: [{ key: "n", type: "number", label: "N", default: 1, min: 0, max: 9, step: 1 }], program: null },
  problem: null,
  granted: ["media.read"],
  settings: {},
  saved: null,
  revision: 1,
  running: false,
  failure: null,
  log: [],
  ...over,
});
const song = { title: "T", artist: "A", album: "", player: "P", playing: true };

describe("PluginHost", () => {
  const started: Array<{ init: { saved: unknown }; events: RunnerEvents; send: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }> = [];
  const backend = { code: vi.fn(async () => "code"), report: vi.fn(), log: vi.fn(), save: vi.fn(), media: vi.fn(), added: vi.fn(), removed: vi.fn(), popup: vi.fn(), icon: vi.fn(), button: vi.fn(), widget: vi.fn(), startProgram: vi.fn(async () => {}), sendProgram: vi.fn(async () => {}) } satisfies HostBackend;
  let host: PluginHost;
  beforeEach(() => {
    vi.clearAllMocks();
    started.length = 0;
    host = new PluginHost(backend, (_code, init, _rights, events) => {
      const run = { init, events, send: vi.fn(), stop: vi.fn() };
      started.push(run);
      return run;
    });
  });

  it("runs only what is on and has no problem", async () => {
    await host.sync([plugin({ enabled: false }), plugin({ id: "c.d", problem: "too new" }), plugin({ id: "e.f", manifest: null })]);
    expect(started).toHaveLength(0);
    await host.sync([plugin()]);
    await host.sync([plugin()]);
    expect(started).toHaveLength(1);
  });

  it("restarts for a new revision, and stops when switched off", async () => {
    await host.sync([plugin()]);
    await host.sync([plugin({ revision: 2 })]);
    expect(started[0].stop).toHaveBeenCalledOnce();
    expect(started).toHaveLength(2);
    await host.sync([plugin({ revision: 2, enabled: false })]);
    expect(started[1].stop).toHaveBeenCalledOnce();
  });

  it("leaves a failed one alone until it's asked to restart", async () => {
    await host.sync([plugin()]);
    started[0].events.onFailed("oops");
    expect(backend.report).toHaveBeenCalledWith("a.b", 1, false, "oops");
    await host.sync([plugin()]);
    expect(started).toHaveLength(1);
    await host.sync([plugin({ revision: 2 })]);
    expect(started).toHaveLength(2);
  });

  it("reports code that can't be read", async () => {
    backend.code.mockRejectedValueOnce("gone");
    await host.sync([plugin()]);
    expect(backend.report).toHaveBeenCalledWith("a.b", 1, false, "gone");
  });

  it("tells what's playing only with the permission, and only when it changed", async () => {
    await host.sync([plugin(), plugin({ id: "c.d", granted: [] })]);
    host.tell("media", song);
    host.tell("media", { ...song });
    expect(started[0].send.mock.calls).toEqual([["media", song]]);
    started[1].events.onStarted();
    expect(started[1].send).not.toHaveBeenCalled();
    expect(host.wants("battery.read")).toBe(false);
  });

  it("passes on changed settings without a restart", async () => {
    await host.sync([plugin()]);
    await host.sync([plugin({ settings: { n: 5 } })]);
    await host.sync([plugin({ settings: { n: 5 } })]);
    expect(started[0].send.mock.calls).toEqual([["settings", { n: 5 }]]);
  });

  it("passes on clicks to the plugin they're for", async () => {
    await host.sync([plugin(), plugin({ id: "c.d" })]);
    host.press("a.b");
    host.control("c.d", "stop");
    host.control("gone", "stop");
    expect(started[0].send.mock.calls).toEqual([["button"]]);
    expect(started[1].send.mock.calls).toEqual([["control", "stop"]]);
  });

  it("starts its program first, and passes messages both ways", async () => {
    // It talks before the plugin's own code is there.
    backend.startProgram.mockImplementationOnce(async () => host.fromProgram("a.b", 1, "hello"));
    await host.sync([plugin({ granted: ["program"] }), plugin({ id: "c.d" })]);
    expect(backend.startProgram.mock.calls).toEqual([["a.b", 1]]);
    host.fromProgram("a.b", 1, { cpu: 12 });
    host.fromProgram("a.b", 0, "from the run before");
    expect(started[0].send.mock.calls).toEqual([["program", "hello"], ["program", { cpu: 12 }]]);
  });

  it("sends its program one message after the other, even if one fails", async () => {
    await host.sync([plugin({ granted: ["program"] })]);
    let answer = (_error: string) => {};
    backend.sendProgram.mockImplementationOnce(() => new Promise((_, reject) => (answer = reject)));
    for (const value of [1, 2]) started[0].events.onMessage({ type: "program", value });
    await Promise.resolve();
    expect(backend.sendProgram.mock.calls).toEqual([["a.b", 1]]);
    answer("full");
    await vi.waitFor(() => expect(backend.sendProgram.mock.calls).toEqual([["a.b", 1], ["a.b", 2]]));
  });

  it("stops with its program, unless that had nothing more to do", async () => {
    await host.sync([plugin({ granted: ["program"] })]);
    host.programEnded("a.b", 1, null);
    host.programEnded("a.b", 0, "not this one");
    expect(started[0].stop).not.toHaveBeenCalled();
    host.programEnded("a.b", 1, "crashed");
    expect(started[0].stop).toHaveBeenCalledOnce();
    expect(backend.log).toHaveBeenCalledWith("a.b", ["Its program has ended"]);
    expect(backend.report.mock.calls).toEqual([["a.b", 1, false, "crashed"]]);

    backend.startProgram.mockRejectedValueOnce("blocked");
    await host.sync([plugin({ granted: ["program"], revision: 2 })]);
    expect(started).toHaveLength(1);
    expect(backend.report).toHaveBeenLastCalledWith("a.b", 2, false, "blocked");
  });

  it("says whether its widget can be seen", async () => {
    const manifest = { ...plugin().manifest!, places: ["widget" as const] };
    host.widgetSeen("a.b", true);
    await host.sync([plugin({ manifest, granted: [] })]);
    started[0].events.onStarted();
    host.widgetSeen("a.b", true); // opened: it's there before its row has gone
    host.widgetSeen("a.b", false);
    host.widgetSeen("a.b", false);
    expect(started[0].send.mock.calls).toEqual([["visible", true], ["visible", false]]);
  });

  it("starts again with what was saved last, unless it was removed", async () => {
    await host.sync([plugin()]);
    started[0].events.onMessage({ type: "save", value: { count: 1 } });
    started[0].events.onMessage({ type: "save", value: { count: 2 } });
    await host.sync([plugin({ revision: 2 })]);
    expect(backend.save.mock.calls).toEqual([["a.b", { count: 2 }]]);
    expect(started[1].init.saved).toEqual({ count: 2 });
    await host.sync([]);
    await host.sync([plugin({ revision: 3 })]);
    expect(started[2].init.saved).toBeNull();
  });
});
