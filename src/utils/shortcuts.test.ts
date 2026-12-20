import { describe, expect, it } from "vitest";
import { bindingText, boundElsewhere, cleanBindings, comboFromEvent, DEFAULT_BINDINGS, isDefault, keyCaps } from "./shortcuts";

const key = (code: string, mods: Partial<{ ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean }> = {}) => ({
  code,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...mods,
});

describe("comboFromEvent", () => {
  it("builds a binding in a fixed modifier order", () => {
    expect(comboFromEvent(key("KeyP", { altKey: true, ctrlKey: true }))).toBe("Ctrl+Alt+KeyP");
    expect(comboFromEvent(key("ArrowUp", { metaKey: true, shiftKey: true }))).toBe("Shift+Win+ArrowUp");
    expect(comboFromEvent(key("F8", { altKey: true }))).toBe("Alt+F8");
  });
  it("waits while only modifiers are held", () => {
    expect(comboFromEvent(key("ControlLeft", { ctrlKey: true }))).toBe("wait");
    expect(comboFromEvent(key("AltRight", { altKey: true }))).toBe("wait");
  });
  it("refuses keys that would swallow typing or can't be used", () => {
    expect(comboFromEvent(key("KeyA"))).toBe("invalid");
    expect(comboFromEvent(key("KeyA", { shiftKey: true }))).toBe("invalid");
    expect(comboFromEvent(key("IntlRo", { ctrlKey: true }))).toBe("invalid");
  });
});

describe("keyCaps and bindingText", () => {
  it("shows keys the way they are printed", () => {
    expect(keyCaps("Ctrl+Alt+KeyN")).toEqual(["Ctrl", "Alt", "N"]);
    expect(keyCaps("Ctrl+Alt+ArrowLeft")).toEqual(["Ctrl", "Alt", "←"]);
    expect(keyCaps("Alt+Digit5")).toEqual(["Alt", "5"]);
    expect(keyCaps("")).toEqual([]);
    expect(bindingText("Ctrl+Alt+Space")).toBe("Ctrl + Alt + Space");
    expect(bindingText("")).toBe("Not set");
  });
});

describe("bindings", () => {
  it("finds a binding another action already uses", () => {
    expect(boundElsewhere(DEFAULT_BINDINGS, "next", "Ctrl+Alt+Space")).toBe("toggle");
    expect(boundElsewhere(DEFAULT_BINDINGS, "toggle", "Ctrl+Alt+Space")).toBeNull();
    expect(boundElsewhere(DEFAULT_BINDINGS, "toggle", "")).toBeNull();
  });
  it("cleans saved bindings", () => {
    expect(cleanBindings(undefined)).toEqual(DEFAULT_BINDINGS);
    const saved = cleanBindings({ toggle: "Alt+KeyP", next: 3, bogus: "x" });
    expect(saved.toggle).toBe("Alt+KeyP");
    expect(saved.next).toBe(DEFAULT_BINDINGS.next);
    expect(saved).not.toHaveProperty("bogus");
    expect(cleanBindings({ notch: "" }).notch).toBe("");
  });
  it("knows when nothing was changed", () => {
    expect(isDefault(DEFAULT_BINDINGS)).toBe(true);
    expect(isDefault({ ...DEFAULT_BINDINGS, notch: "" })).toBe(false);
  });
});
