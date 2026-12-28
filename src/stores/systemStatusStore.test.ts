import { describe, expect, it } from "vitest";
import { batteryAlertAllowed, batteryText, levelText, levelTone } from "./systemStatusStore";

const alert = (kind: "pluggedIn" | "unplugged" | "low" | "critical" | "full", percent = 64) => ({ kind, percent, pluggedIn: kind === "pluggedIn" || kind === "full" });

describe("batteryText", () => {
  it("says what happened and the level", () => {
    expect(batteryText(alert("pluggedIn"))).toBe("Charging · 64%");
    expect(batteryText(alert("unplugged"))).toBe("On battery · 64%");
    expect(batteryText(alert("low", 20))).toBe("Battery low · 20%");
    expect(batteryText(alert("critical", 9))).toBe("Battery very low · 9%");
    expect(batteryText(alert("full", 100))).toBe("Fully charged");
  });
});

describe("batteryAlertAllowed", () => {
  it("lets only low-battery warnings through Do Not Disturb", () => {
    expect(batteryAlertAllowed(alert("pluggedIn"), false)).toBe(true);
    expect(batteryAlertAllowed(alert("pluggedIn"), true)).toBe(false);
    expect(batteryAlertAllowed(alert("full"), true)).toBe(false);
    expect(batteryAlertAllowed(alert("low"), true)).toBe(true);
    expect(batteryAlertAllowed(alert("critical"), true)).toBe(true);
  });
});

describe("the battery widget", () => {
  it("says what the battery does", () => {
    expect(levelText({ percent: 85, pluggedIn: true })).toBe("Charging");
    expect(levelText({ percent: 100, pluggedIn: true })).toBe("Fully charged");
    expect(levelText({ percent: 100, pluggedIn: false })).toBe("On battery");
  });
  it("warns at the levels the pop-ups do, unless it is charging", () => {
    const tone = (percent: number, pluggedIn = false) => levelTone({ percent, pluggedIn });
    expect([tone(21), tone(20), tone(11), tone(10), tone(5, true)]).toEqual([undefined, "warn", "warn", "danger", undefined]);
  });
});
