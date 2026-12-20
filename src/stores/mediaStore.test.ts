import { describe, expect, it } from "vitest";
import type { MediaState } from "../types/media";
import { HOLD_MS, withHeldModes, type HeldModes } from "./mediaStore";

const base = { shuffle: false, repeat: "none" } as MediaState;

describe("shuffle/repeat right after a click", () => {
  it("keeps the clicked value while the player still reports the old one", () => {
    const held: HeldModes = { shuffle: { value: true, until: 1000 + HOLD_MS } };
    expect(withHeldModes(base, held, 1100).shuffle).toBe(true);
    expect(held.shuffle).toBeDefined();
  });

  it("lets go once the player confirms it", () => {
    const held: HeldModes = { repeat: { value: "list", until: 1000 + HOLD_MS } };
    expect(withHeldModes({ ...base, repeat: "list" }, held, 1200).repeat).toBe("list");
    expect(held.repeat).toBeUndefined();
    // Later reports are shown as they are.
    expect(withHeldModes(base, held, 1300).repeat).toBe("none");
  });

  it("gives up after the hold time, showing what the player really has", () => {
    const held: HeldModes = { shuffle: { value: true, until: 1000 + HOLD_MS } };
    expect(withHeldModes(base, held, 1000 + HOLD_MS).shuffle).toBe(false);
    expect(held.shuffle).toBeUndefined();
  });
});
