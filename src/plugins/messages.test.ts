import { describe, expect, it } from "vitest";
import { cleanText, readMessage, settingValues, type Rights } from "./messages";
import type { PluginSetting } from "./types";

const none: Rights = { granted: [], places: [] };
const all: Rights = { granted: ["media.read", "media.control", "battery.read", "popup"], places: ["icon", "button"] };
const read = (m: unknown, rights = all) => readMessage(JSON.stringify(m), rights);

describe("messages from plugins", () => {
  it("are refused without the permission or place", () => {
    expect(read({ type: "popup", popup: { text: "hi" } }, none)).toContain('"popup"');
    expect(read({ type: "media", command: "next" }, none)).toContain('"media.control"');
    expect(read({ type: "icon", icon: { text: "1" } }, none)).toContain('"icon"');
    expect(read({ type: "button", button: {} }, none)).toContain('"button"');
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
