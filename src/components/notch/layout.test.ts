import { describe, expect, it } from "vitest";
import { DISTANCE_ROW_HEIGHT, MAX_EXTRA_ROWS, MAX_PILL, MAX_PLAYER_ROWS, SHORTCUT_WARN_HEIGHT, pillSize, SETTINGS_HEIGHT, SIZES, UPDATE_ROW_HEIGHT } from "./layout";
import { SHORTCUT_ACTIONS } from "../../utils/shortcuts";

describe("settings size", () => {
  it("fits each tab", () => {
    expect(pillSize("settings", true, "alerts").h).toBe(SETTINGS_HEIGHT.alerts);
    expect(pillSize("settings", false)).toEqual({ w: SIZES.settings.w, h: SETTINGS_HEIGHT.general });
  });

  it("General grows only while an update is ready", () => {
    expect(pillSize("settings", true, "general", { extraRows: 1 }).h).toBe(SETTINGS_HEIGHT.general + UPDATE_ROW_HEIGHT);
    expect(pillSize("settings", true, "general", { extraRows: 2 }).h).toBe(SETTINGS_HEIGHT.general + 2 * UPDATE_ROW_HEIGHT);
    expect(pillSize("settings", true, "alerts", { extraRows: 2 }).h).toBe(SETTINGS_HEIGHT.alerts);
  });

  it("General grows by a row in Island style, for the distance from top", () => {
    expect(pillSize("settings", true, "general", { distanceRow: true }).h).toBe(SETTINGS_HEIGHT.general + DISTANCE_ROW_HEIGHT);
    expect(pillSize("settings", true, "general", { distanceRow: true, extraRows: 1 }).h).toBe(
      SETTINGS_HEIGHT.general + DISTANCE_ROW_HEIGHT + UPDATE_ROW_HEIGHT,
    );
    expect(pillSize("settings", true, "behaviour", { distanceRow: true }).h).toBe(SETTINGS_HEIGHT.behaviour);
  });

  it("the shelf has one size, with or without a track", () => {
    expect(pillSize("shelf", true)).toEqual(SIZES.shelf);
    expect(pillSize("shelf", false, "players", { lyrics: true })).toEqual(SIZES.shelf);
    expect(MAX_PILL.w).toBeGreaterThanOrEqual(SIZES.shelf.w);
    expect(MAX_PILL.h).toBeGreaterThanOrEqual(SIZES.shelf.h);
  });

  it("while files are dragged over it, the shelf covers the view it opened from", () => {
    // Shrinking from under the pointer would end the drag, and an empty shelf would close again.
    expect(pillSize("shelf", true, "general", { lyrics: true, dropFrom: "expanded" })).toEqual(SIZES.expandedLyrics);
    expect(pillSize("shelf", true, "shortcuts", { dropFrom: "settings" })).toEqual(pillSize("settings", true, "shortcuts"));
    // Smaller views: the shelf's own size.
    expect(pillSize("shelf", true, "general", { dropFrom: "compact" })).toEqual(SIZES.shelf);
    expect(pillSize("shelf", false, "general", { dropFrom: "expanded" })).toEqual(SIZES.shelf);
    expect(pillSize("shelf", true, "general", { dropFrom: null })).toEqual(SIZES.shelf);
  });

  it("other views ignore the tab", () => {
    expect(pillSize("expanded", true, "shortcuts")).toEqual(SIZES.expanded);
  });

  it("the expanded player grows for lyrics only while it has a track", () => {
    expect(pillSize("expanded", true, "general", { lyrics: true })).toEqual(SIZES.expandedLyrics);
    expect(pillSize("expanded", false, "general", { lyrics: true })).toEqual(SIZES.expandedIdle);
    expect(pillSize("compact", true, "general", { lyrics: true })).toEqual(SIZES.compact);
  });

  it("the whole song's lyrics take the panel's place", () => {
    const full = { lyrics: true, fullLyrics: true };
    expect(pillSize("expanded", true, "general", full)).toEqual(SIZES.expandedFullLyrics);
    expect(pillSize("expanded", false, "general", full)).toEqual(SIZES.expandedIdle);
    expect(pillSize("compact", true, "general", full)).toEqual(SIZES.compact);
  });

  it("Alerts grows for the battery and quiet-hours rows", () => {
    expect(pillSize("settings", true, "alerts").h).toBe(SETTINGS_HEIGHT.alerts);
    expect(pillSize("settings", true, "alerts", { alertRows: 2 }).h).toBe(SETTINGS_HEIGHT.alerts + 2 * UPDATE_ROW_HEIGHT);
    expect(pillSize("settings", true, "general", { alertRows: 2 }).h).toBe(SETTINGS_HEIGHT.general);
  });

  it("Players grows a row per player, up to a limit", () => {
    expect(pillSize("settings", true, "players", { playerRows: 0 }).h).toBe(SETTINGS_HEIGHT.players);
    expect(pillSize("settings", true, "players", { playerRows: 3 }).h).toBe(SETTINGS_HEIGHT.players + 2 * UPDATE_ROW_HEIGHT);
    expect(pillSize("settings", true, "players", { playerRows: 40 })).toEqual(
      pillSize("settings", true, "players", { playerRows: MAX_PLAYER_ROWS }),
    );
  });

  it("the native window is tall enough for every tab", () => {
    expect(MAX_PILL.h).toBeGreaterThanOrEqual(
      Math.max(
        ...Object.values(SETTINGS_HEIGHT),
        SETTINGS_HEIGHT.general + DISTANCE_ROW_HEIGHT + MAX_EXTRA_ROWS * UPDATE_ROW_HEIGHT,
        SETTINGS_HEIGHT.players + (MAX_PLAYER_ROWS - 1) * UPDATE_ROW_HEIGHT,
        SETTINGS_HEIGHT.alerts + 2 * UPDATE_ROW_HEIGHT,
        SETTINGS_HEIGHT.shortcuts + SHORTCUT_ACTIONS.length * SHORTCUT_WARN_HEIGHT,
      ),
    );
  });
});
