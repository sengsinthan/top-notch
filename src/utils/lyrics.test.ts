import { describe, expect, it } from "vitest";
import { lineIndexAt, parseLrc, plainLines } from "./lyrics";

describe("parseLrc", () => {
  it("reads timestamps in the usual forms", () => {
    expect(parseLrc("[00:01.50] One\n[00:03.123]Two\n[01:02] Three\n[00:04:20] Four")).toEqual([
      { timeMs: 1500, text: "One" },
      { timeMs: 3123, text: "Two" },
      { timeMs: 4200, text: "Four" },
      { timeMs: 62_000, text: "Three" },
    ]);
  });

  it("repeats a line with several stamps and keeps empty lines as breaks", () => {
    expect(parseLrc("[00:10.00][00:20.00] Chorus\r\n[00:15.00]")).toEqual([
      { timeMs: 10_000, text: "Chorus" },
      { timeMs: 15_000, text: "" },
      { timeMs: 20_000, text: "Chorus" },
    ]);
  });

  it("ignores metadata and applies the offset", () => {
    expect(parseLrc("[ar: Someone]\n[offset:+500]\nplain text\n[00:02.00] Line")).toEqual([
      { timeMs: 1500, text: "Line" },
    ]);
  });

  it("keeps brackets inside the text", () => {
    expect(parseLrc("[00:01.00] Word [x2]")).toEqual([{ timeMs: 1000, text: "Word [x2]" }]);
  });

  it("returns nothing for unsynced text", () => {
    expect(parseLrc("just\nwords")).toEqual([]);
  });
});

describe("plainLines", () => {
  it("keeps the empty lines between verses, but not around the text", () => {
    expect(plainLines("\n One \r\nTwo\n\nThree\n\n").map((l) => l.text)).toEqual(["One", "Two", "", "Three"]);
  });
});

describe("lineIndexAt", () => {
  const lines = parseLrc("[00:01.00] a\n[00:02.00] b\n[00:03.00] c");
  it("finds the line being sung", () => {
    expect(lineIndexAt(lines, 0)).toBe(-1);
    expect(lineIndexAt(lines, 1000)).toBe(0);
    expect(lineIndexAt(lines, 2500)).toBe(1);
    expect(lineIndexAt(lines, 99_000)).toBe(2);
    expect(lineIndexAt([], 1000)).toBe(-1);
  });
});
