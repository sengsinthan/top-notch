import { describe, expect, it } from "vitest";
import { MAX_PILL, pillSize, SETTINGS_HEIGHT, SIZES } from "./layout";

describe("settings size", () => {
  it("fits each tab", () => {
    expect(pillSize("settings", true, "alerts").h).toBe(SETTINGS_HEIGHT.alerts);
    expect(pillSize("settings", false)).toEqual({ w: SIZES.settings.w, h: SETTINGS_HEIGHT.general });
  });

  it("other views ignore the tab", () => {
    expect(pillSize("expanded", true, "shortcuts")).toEqual(SIZES.expanded);
  });

  it("the native window is tall enough for every tab", () => {
    expect(MAX_PILL.h).toBeGreaterThanOrEqual(Math.max(...Object.values(SETTINGS_HEIGHT)));
  });
});
