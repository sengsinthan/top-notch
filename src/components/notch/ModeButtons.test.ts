import { describe, expect, it } from "vitest";
import { lockKeyText } from "../../stores/lockKeyStore";
import { nextRepeat } from "./ModeButtons";

describe("nextRepeat", () => {
  it("cycles off → all → this track → off", () => {
    expect(nextRepeat("none")).toBe("list");
    expect(nextRepeat("list")).toBe("track");
    expect(nextRepeat("track")).toBe("none");
  });

  it("starts at all when the player doesn't report a mode", () => {
    expect(nextRepeat(null)).toBe("list");
  });
});

describe("lockKeyText", () => {
  it("names the key and its state", () => {
    expect(lockKeyText("capsLock", true)).toBe("Caps Lock on");
    expect(lockKeyText("numLock", false)).toBe("Num Lock off");
  });
});
