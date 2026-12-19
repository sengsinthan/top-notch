import { describe, expect, it } from "vitest";
import { formatTime } from "./formatTime";
import { positionAt } from "./timeline";

describe("formatTime", () => {
  it("formats minutes and seconds", () => {
    expect(formatTime(0)).toBe("0:00");
    expect(formatTime(49_000)).toBe("0:49");
    expect(formatTime(128_999)).toBe("2:08");
    expect(formatTime(600_000)).toBe("10:00");
  });
  it("formats hours", () => {
    expect(formatTime(3_723_000)).toBe("1:02:03");
  });
  it("handles invalid input", () => {
    expect(formatTime(-5)).toBe("0:00");
    expect(formatTime(Number.NaN)).toBe("0:00");
    expect(formatTime(Number.POSITIVE_INFINITY)).toBe("0:00");
  });
});

describe("positionAt", () => {
  const tl = { positionMs: 10_000, durationMs: 60_000, capturedAtMs: 1_000 };
  it("returns 0 without a timeline", () => {
    expect(positionAt(null, "playing", 1, 5_000)).toBe(0);
  });
  it("does not advance when paused", () => {
    expect(positionAt(tl, "paused", 1, 9_000)).toBe(10_000);
  });
  it("advances while playing, scaled by rate", () => {
    expect(positionAt(tl, "playing", 1, 4_000)).toBe(13_000);
    expect(positionAt(tl, "playing", 2, 4_000)).toBe(16_000);
  });
  it("clamps to duration and ignores clock skew", () => {
    expect(positionAt(tl, "playing", 1, 999_999)).toBe(60_000);
    expect(positionAt(tl, "playing", 1, 0)).toBe(10_000);
  });
});
