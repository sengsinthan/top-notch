import { describe, expect, it } from "vitest";
import { MAX_PILL } from "../components/notch/layout";
import { FEATURES, featureView } from ".";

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
});
