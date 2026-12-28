import { describe, expect, it } from "vitest";
import { MAX_PILL } from "../components/notch/layout";
import { FEATURES, featureView, topHud } from ".";
import type { HudContent } from "./types";

describe("features", () => {
  it("have views that fit the native window, which never resizes", () => {
    for (const { id, view } of FEATURES) {
      if (!view) continue;
      expect(view.size.w, id).toBeLessThanOrEqual(MAX_PILL.w);
      expect(view.size.h, id).toBeLessThanOrEqual(MAX_PILL.h);
    }
  });

  it("are found by their view; the notch's own views belong to none", () => {
    expect(featureView("shelf")?.name).toBe("shelf");
    expect(featureView("expanded")).toBeUndefined();
  });

  it("show the most important pop-up, whatever their order", () => {
    const hud = (priority: number): HudContent => ({ key: `${priority}`, priority, label: "", icon: null, bar: null, text: "" });
    expect(topHud([hud(1), null, hud(4), hud(2)])?.priority).toBe(4);
    expect(topHud([null, null])).toBeNull();
  });
});
