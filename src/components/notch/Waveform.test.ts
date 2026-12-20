import { describe, expect, it } from "vitest";
import { barWeight, nextBarHeight, REST } from "./Waveform";

describe("waveform from the live level", () => {
  it("rests when silent and fills up when loud", () => {
    expect(nextBarHeight(REST, 0, 1, 1)).toBe(REST);
    expect(nextBarHeight(REST, 1, 1, 1)).toBe(1);
  });

  it("rises at once but falls back smoothly", () => {
    const up = nextBarHeight(REST, 0.8, 1, 1);
    expect(up).toBeGreaterThan(0.8);
    const down = nextBarHeight(up, 0, 1, 1);
    expect(down).toBeLessThan(up);
    expect(down).toBeGreaterThan(REST);
    let h = up;
    for (let i = 0; i < 12; i++) h = nextBarHeight(h, 0, 1, 1);
    expect(h).toBeCloseTo(REST, 2);
  });

  it("makes the middle bars a little taller", () => {
    expect(barWeight(2, 5)).toBe(1);
    expect(barWeight(0, 5)).toBeLessThan(barWeight(1, 5));
    expect(barWeight(0, 5)).toBeCloseTo(barWeight(4, 5));
  });
});
