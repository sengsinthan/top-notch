import { describe, expect, it } from "vitest";
import { EMPTY_WIDGET } from "../plugins/messages";
import type { ActivePlugin } from "../stores/pluginStore";
import { AS_IS } from "../utils/arrangement";
import { firstWidget } from "./useWidget";

const plugin = (id: string, active: boolean | null): ActivePlugin => ({
  id, name: id, path: null, places: [], icon: null, button: { label: "", on: true }, widget: active === null ? null : { ...EMPTY_WIDGET, active },
});

describe("the widget the notch opens with", () => {
  const timer = plugin("a.timer", true);
  const other = plugin("b.other", true);

  it("is the music's while it plays", () => {
    expect(firstWidget(true, [timer], AS_IS)).toBeNull();
  });
  it("else one that is in the middle of something", () => {
    expect(firstWidget(false, [plugin("a.idle", false), plugin("a.none", null), timer], AS_IS)).toBe("a.timer");
    expect(firstWidget(false, [plugin("a.idle", false)], AS_IS)).toBeNull();
  });
  it("the user's first one of several, and never one they hid", () => {
    expect(firstWidget(false, [timer, other], { order: ["plugin:b.other"], hidden: [] })).toBe("b.other");
    expect(firstWidget(false, [timer, other], { order: [], hidden: ["plugin:a.timer"] })).toBe("b.other");
    expect(firstWidget(false, [timer], { order: [], hidden: ["plugin:a.timer"] })).toBeNull();
  });
});
