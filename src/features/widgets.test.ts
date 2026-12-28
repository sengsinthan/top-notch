import { describe, expect, it } from "vitest";
import { EMPTY_WIDGET } from "../plugins/messages";
import type { ActivePlugin } from "../stores/pluginStore";
import { AS_IS } from "../utils/arrangement";
import { firstWidget, shownWidgets } from "./widgets";

const plugin = (id: string, active: boolean | null): ActivePlugin => ({
  id, name: id, path: null, places: [], icon: null, button: { label: "", on: true }, widget: active === null ? null : { ...EMPTY_WIDGET, active },
});

describe("the widgets in the open notch", () => {
  const ids = ["music", "plugin:a.timer", "battery"];
  it("follow the user's order, without the ones they hid", () => {
    expect(shownWidgets(ids, AS_IS)).toEqual(ids);
    expect(shownWidgets(ids, { order: ["battery", "gone", "music"], hidden: ["plugin:a.timer"] })).toEqual(["battery", "music"]);
  });
  it("always include the music", () => {
    expect(shownWidgets(ids, { order: [], hidden: ids })).toEqual(["music"]);
  });
});

describe("the widget that is open first", () => {
  const timer = plugin("a.timer", true);
  const other = plugin("b.other", true);

  it("is the music while it plays", () => {
    expect(firstWidget(true, [timer], AS_IS)).toBe("music");
  });
  it("else one that is in the middle of something", () => {
    expect(firstWidget(false, [plugin("a.idle", false), plugin("a.none", null), timer], AS_IS)).toBe("plugin:a.timer");
    expect(firstWidget(false, [plugin("a.idle", false)], AS_IS)).toBe("music");
  });
  it("is the user's first of several, and never one they hid", () => {
    expect(firstWidget(false, [timer, other], { order: ["plugin:b.other"], hidden: [] })).toBe("plugin:b.other");
    expect(firstWidget(false, [timer, other], { order: [], hidden: ["plugin:a.timer"] })).toBe("plugin:b.other");
    expect(firstWidget(false, [timer], { order: [], hidden: ["plugin:a.timer"] })).toBe("music");
  });
});
