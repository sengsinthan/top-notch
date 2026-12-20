import { describe, expect, it } from "vitest";
import { MAX_EXTRA_ROWS, MAX_PILL, pillSize, SETTINGS_HEIGHT, SIZES, UPDATE_ROW_HEIGHT } from "./layout";

describe("settings size", () => {
  it("fits each tab", () => {
    expect(pillSize("settings", true, "alerts").h).toBe(SETTINGS_HEIGHT.alerts);
    expect(pillSize("settings", false)).toEqual({ w: SIZES.settings.w, h: SETTINGS_HEIGHT.general });
  });

  it("General grows only while an update is ready", () => {
    expect(pillSize("settings", true, "general", 1).h).toBe(SETTINGS_HEIGHT.general + UPDATE_ROW_HEIGHT);
    expect(pillSize("settings", true, "general", 2).h).toBe(SETTINGS_HEIGHT.general + 2 * UPDATE_ROW_HEIGHT);
    expect(pillSize("settings", true, "alerts", 2).h).toBe(SETTINGS_HEIGHT.alerts);
  });

  it("other views ignore the tab", () => {
    expect(pillSize("expanded", true, "shortcuts")).toEqual(SIZES.expanded);
  });

  it("the native window is tall enough for every tab", () => {
    expect(MAX_PILL.h).toBeGreaterThanOrEqual(Math.max(...Object.values(SETTINGS_HEIGHT), SETTINGS_HEIGHT.general + MAX_EXTRA_ROWS * UPDATE_ROW_HEIGHT));
  });
});
