import { describe, expect, it } from "vitest";
import { barOpacity, barWeight, nextBarHeight, pushLevel, REST, rippleDistance } from "./Waveform";

describe("waveform from the live level", () => {
  it("ripples out from the middle", () => {
    expect([0, 1, 2, 3, 4].map((i) => rippleDistance(i, 5))).toEqual([2, 1, 0, 1, 2]);
    expect([0, 1, 2, 3].map((i) => rippleDistance(i, 4))).toEqual([1, 0, 0, 1]);
  });

  it("keeps the newest level first, for the middle bar", () => {
    let h: number[] = [];
    for (const l of [0.1, 0.5, 0.9, 0.3]) h = pushLevel(h, l, 3);
    expect(h).toEqual([0.3, 0.9, 0.5]);
  });

  it("makes the middle tallest and brightest", () => {
    expect(barWeight(0)).toBe(1);
    expect(barWeight(2)).toBeLessThan(barWeight(1));
    expect(barOpacity(2)).toBeLessThan(barOpacity(0));
  });

  it("rises quickly and falls back more slowly, without snapping", () => {
    const up = nextBarHeight(REST, 1, 1);
    expect(up).toBeGreaterThan(0.7);
    expect(up).toBeLessThan(1);
    const down = nextBarHeight(1, 0, 1);
    expect(1 - down).toBeLessThan(up - REST);
    let h = 1;
    for (let i = 0; i < 20; i++) h = nextBarHeight(h, 0, 1);
    expect(h).toBeCloseTo(REST, 2);
  });
});
