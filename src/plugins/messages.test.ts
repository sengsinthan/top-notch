import { describe, expect, it } from "vitest";
import { cleanText, EMPTY_WIDGET, readMessage, settingValues, type PluginWidgetState, type Rights } from "./messages";
import type { PluginSetting } from "./types";

const none: Rights = { granted: [], places: [] };
const all: Rights = { granted: ["media.read", "media.control", "battery.read", "popup"], places: ["icon", "button", "widget"] };
const read = (m: unknown, rights = all) => readMessage(JSON.stringify(m), rights);

describe("messages from plugins", () => {
  it("are refused without the permission or place", () => {
    expect(read({ type: "popup", popup: { text: "hi" } }, none)).toContain('"popup"');
    expect(read({ type: "media", command: "next" }, none)).toContain('"media.control"');
    expect(read({ type: "icon", icon: { text: "1" } }, none)).toContain('"icon"');
    expect(read({ type: "button", button: {} }, none)).toContain('"button"');
    expect(read({ type: "widget", widget: {} }, none)).toContain('"widget"');
    expect(read({ type: "program", value: 1 }, none)).toContain('"program"');
  });

  it("are refused when they make no sense", () => {
    expect(readMessage("{", all)).toBe("Not a message");
    expect(readMessage(undefined, all)).toBe("Not a message");
    expect(read([1])).toBe("Not a message");
    expect(read({ type: "quit" })).toBe("Unknown message");
    expect(read({ type: "media", command: "seek" })).toContain("media()");
    expect(read({ type: "popup", popup: { text: " \n " } })).toBe("A pop-up needs a text");
  });

  it("keep within what the notch can show", () => {
    expect(read({ type: "popup", popup: { text: "x".repeat(500), tone: "pink", seconds: 1e9 } })).toEqual({
      type: "popup",
      popup: { text: `${"x".repeat(39)}…`, bar: null, tone: undefined, ms: 6000 },
    });
    expect(read({ type: "popup", popup: { text: "seventy", bar: 7 } })).toMatchObject({ popup: { text: "seve…", bar: 1 } });
    expect(read({ type: "popup", popup: "Just text" })).toMatchObject({ popup: { text: "Just text", bar: null, ms: 2000 } });
    expect(read({ type: "icon", icon: { text: 42, label: { evil: true } } })).toEqual({ type: "icon", icon: { text: "42", label: "" } });
    expect(read({ type: "icon", icon: null })).toEqual({ type: "icon", icon: null });
  });
});

describe("a plugin's widget", () => {
  const widget = (w: unknown) => read({ type: "widget", widget: w });

  it("shows what fits, and nothing that wasn't given", () => {
    expect(widget(null)).toEqual({ type: "widget", widget: EMPTY_WIDGET });
    expect(widget({ title: "x".repeat(99), text: "a\nb", progress: 7, active: 1, colour: "red" })).toEqual({
      type: "widget",
      widget: { ...EMPTY_WIDGET, title: `${"x".repeat(39)}…`, text: "a b", progress: 1 },
    });
  });

  it("counts down to a time, for a day at most", () => {
    const end = Date.now() + 60_000;
    expect(widget({ countdown: { end, total: 90_000 } })).toMatchObject({ widget: { countdown: { end, total: 90_000 } } });
    const far = widget({ countdown: { end: 1e300, total: 1e300 } }) as { widget: PluginWidgetState };
    expect(far.widget.countdown!.end).toBeLessThanOrEqual(Date.now() + 86_400_000);
    for (const countdown of [{}, { end }, { end, total: 0 }, { end: "soon", total: 1 }]) expect(widget({ countdown })).toContain("countdown");
  });

  it("has up to three controls, each with an id and something to show", () => {
    const stop = { id: "stop", icon: "stop", label: "Stop" };
    expect(widget({ controls: [stop, { id: "more", text: "+five" }] })).toMatchObject({
      widget: { controls: [{ ...stop, text: "" }, { id: "more", icon: null, text: "+fi…", label: "+fi…" }] },
    });
    expect(widget({ controls: [1, 2, 3, 4].map((id) => ({ id, text: id })) })).toContain("3 controls");
    expect(widget({ controls: [stop, stop] })).toContain('"id"');
    expect(widget({ controls: ["stop"] })).toContain('"id"');
    expect(widget({ controls: [{ id: "x", icon: "bomb" }] })).toContain('"icon"');
  });
});

describe("cleanText", () => {
  it("makes one plain line of it", () => {
    expect(cleanText("a\nb\u0000c\u202Ed", 20)).toBe("a b c d");
    expect(cleanText("🎵🎵🎵🎵", 3)).toBe("🎵🎵…");
    expect(cleanText({}, 5)).toBe("");
  });
});

describe("a plugin's settings", () => {
  const settings: PluginSetting[] = [
    { key: "on", type: "switch", label: "On", default: true },
    { key: "n", type: "number", label: "N", default: 3, min: 1, max: 5, step: 1 },
    { key: "size", type: "choice", label: "Size", default: "s", options: [{ value: "s", label: "S" }, { value: "l", label: "L" }] },
    { key: "name", type: "text", label: "Name", default: "x" },
  ];
  it("use what was saved, where it still fits", () => {
    expect(settingValues(settings, { on: false, n: 99, size: "l", name: "me", old: 1 })).toEqual({ on: false, n: 5, size: "l", name: "me" });
  });
  it("fall back to the defaults", () => {
    const defaults = { on: true, n: 3, size: "s", name: "x" };
    expect(settingValues(settings, {})).toEqual(defaults);
    expect(settingValues(settings, { on: "yes", n: null, size: "xl", name: 4 })).toEqual(defaults);
  });
});
