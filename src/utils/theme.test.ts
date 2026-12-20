import { describe, expect, it } from "vitest";
import { accentColor, cleanAccent, cleanTheme, swatchColor } from "./theme";

describe("accentColor", () => {
  it("uses the theme's own colour for None", () => {
    expect(accentColor("mono", "black", { h: 200, s: 0.5 })).toBeNull();
  });
  it("takes the artwork's hue, lighter on dark and darker on light", () => {
    expect(accentColor("artwork", "black", { h: 200.4, s: 0.5 })).toBe("hsl(200 50% 68%)");
    expect(accentColor("artwork", "light", { h: 200, s: 0.5 })).toBe("hsl(200 50% 40%)");
    expect(accentColor("artwork", "glass", { h: 10, s: 0.05 })).toBe("hsl(10 35% 68%)");
    expect(accentColor("artwork", "black", null)).toBeNull();
  });
  it("tunes fixed colours per theme", () => {
    expect(accentColor("blue", "black", null)).toBe("#60a5fa");
    expect(accentColor("blue", "glass", null)).toBe("#60a5fa");
    expect(accentColor("blue", "light", null)).toBe("#2563eb");
    expect(swatchColor("mono", "light")).toBe("var(--color-notch-fg)");
  });
});

describe("saved values", () => {
  it("falls back to Black", () => {
    expect(cleanTheme("light")).toBe("light");
    expect(cleanTheme("neon")).toBe("black");
    expect(cleanTheme(undefined)).toBe("black");
  });
  it("carries over the old artwork tint switch", () => {
    expect(cleanAccent("pink", false)).toBe("pink");
    expect(cleanAccent(undefined, false)).toBe("mono");
    expect(cleanAccent(undefined, true)).toBe("artwork");
    expect(cleanAccent(undefined, undefined)).toBe("artwork");
  });
});
