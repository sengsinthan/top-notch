import { describe, expect, it } from "vitest";
import { dndActive, inQuietHours, parseTime } from "./dnd";

const at = (h: number, m = 0) => new Date(2026, 11, 20, h, m);

describe("parseTime", () => {
  it("reads HH:MM", () => {
    expect(parseTime("22:30")).toBe(22 * 60 + 30);
    expect(parseTime("7:05")).toBe(7 * 60 + 5);
    expect(parseTime("00:00")).toBe(0);
  });
  it("rejects anything else", () => {
    for (const bad of ["", "24:00", "12:60", "12", "ab:cd", "12:5"]) expect(parseTime(bad)).toBeNull();
  });
});

describe("inQuietHours", () => {
  it("handles a range within the day", () => {
    expect(inQuietHours("13:00", "14:00", at(13, 30))).toBe(true);
    expect(inQuietHours("13:00", "14:00", at(14, 0))).toBe(false);
    expect(inQuietHours("13:00", "14:00", at(12, 59))).toBe(false);
  });
  it("handles a range past midnight", () => {
    expect(inQuietHours("22:00", "07:00", at(23))).toBe(true);
    expect(inQuietHours("22:00", "07:00", at(3))).toBe(true);
    expect(inQuietHours("22:00", "07:00", at(7))).toBe(false);
    expect(inQuietHours("22:00", "07:00", at(12))).toBe(false);
  });
  it("treats equal or invalid times as no quiet hours", () => {
    expect(inQuietHours("09:00", "09:00", at(9))).toBe(false);
    expect(inQuietHours("", "07:00", at(3))).toBe(false);
  });
});

describe("dndActive", () => {
  it("follows the chosen mode", () => {
    expect(dndActive("off", "22:00", "07:00", true, at(23))).toBe(false);
    expect(dndActive("windows", "22:00", "07:00", true, at(12))).toBe(true);
    expect(dndActive("windows", "22:00", "07:00", null, at(12))).toBe(false);
    expect(dndActive("scheduled", "22:00", "07:00", true, at(12))).toBe(false);
    expect(dndActive("scheduled", "22:00", "07:00", false, at(23))).toBe(true);
  });
});
