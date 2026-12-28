import { describe, expect, it } from "vitest";
import { pluginStatus } from "./PluginManager";

describe("pluginStatus", () => {
  const p = { problem: null, enabled: true, failure: null, running: false };
  it("tells installed, on and running apart", () => {
    expect(pluginStatus({ ...p, enabled: false }).text).toBe("Off");
    expect(pluginStatus(p).text).toBe("Starting…");
    expect(pluginStatus({ ...p, running: true }).text).toBe("Running");
  });
  it("says why one doesn't run", () => {
    expect(pluginStatus({ ...p, failure: "It stopped responding" })).toEqual({ text: "Stopped: It stopped responding", warn: true });
    expect(pluginStatus({ ...p, enabled: false, problem: "Developer mode is off" }).warn).toBe(true);
  });
});
