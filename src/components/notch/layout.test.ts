import { describe, expect, it } from "vitest";
import { DISTANCE_ROW_HEIGHT, MAX_ALERT_ROWS, MAX_BEHAVIOUR_ROWS, MAX_EXTRA_ROWS, MAX_PILL, MAX_PLAYER_ROWS, ROW_HEIGHT, SHORTCUT_WARN_HEIGHT, pillSize, SETTINGS_HEIGHT, SIZES, UPDATE_ROW_HEIGHT } from "./layout";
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

  const size = { w: 420, h: 150 };

  it("a feature's view has one size, with or without a track", () => {
    expect(pillSize("shelf", true, "general", { feature: { size, covers: null } })).toEqual(size);
    expect(pillSize("shelf", false, "players", { lyrics: true, feature: { size, covers: null } })).toEqual(size);
  });

  it("while files are dragged over it, the shelf covers the view it opened from", () => {
    // Shrinking from under the pointer would end the drag, and an empty shelf would close again.
    expect(pillSize("shelf", true, "general", { lyrics: true, feature: { size, covers: "expanded" } })).toEqual(SIZES.expandedLyrics);
    expect(pillSize("shelf", true, "shortcuts", { feature: { size, covers: "settings" } })).toEqual(pillSize("settings", true, "shortcuts"));
    // Smaller views: the shelf's own size.
    expect(pillSize("shelf", true, "general", { feature: { size, covers: "compact" } })).toEqual(size);
    expect(pillSize("shelf", false, "general", { feature: { size, covers: "expanded" } })).toEqual(size);
  });

  it("other views ignore the tab", () => {
    expect(pillSize("expanded", true, "shortcuts")).toEqual(SIZES.expanded);
  });

  it("the expanded player grows for lyrics only while it has a track", () => {
    expect(pillSize("expanded", true, "general", { lyrics: true })).toEqual(SIZES.expandedLyrics);
    expect(pillSize("expanded", false, "general", { lyrics: true })).toEqual(SIZES.expandedIdle);
    expect(pillSize("compact", true, "general", { lyrics: true })).toEqual(SIZES.compact);
  });

  it("a widget besides the music has the player's size, whatever the music does", () => {
    expect(pillSize("expanded", true, "general", { widget: true, lyrics: true, fullLyrics: true })).toEqual(SIZES.expanded);
    expect(pillSize("expanded", false, "general", { widget: true })).toEqual(SIZES.expanded);
    expect(pillSize("compact", false, "general", { widget: true, rows: 2 })).toEqual(SIZES.compactIdle);
  });

  it("the other widgets add a row each, until the window is full", () => {
    expect(pillSize("expanded", true, "general", { lyrics: true, rows: 2 })).toEqual({ w: SIZES.expanded.w, h: SIZES.expandedLyrics.h + 2 * ROW_HEIGHT });
    expect(pillSize("expanded", false, "general", { rows: 1 })).toEqual({ w: SIZES.expanded.w, h: SIZES.expandedIdle.h + ROW_HEIGHT });
    expect(pillSize("expanded", true, "general", { widget: true, rows: 40 })).toEqual({ w: SIZES.expanded.w, h: MAX_PILL.h });
  });

  it("the whole song's lyrics take the panel's place", () => {
    const full = { lyrics: true, fullLyrics: true };
    expect(pillSize("expanded", true, "general", full)).toEqual(SIZES.expandedFullLyrics);
    expect(pillSize("expanded", false, "general", full)).toEqual(SIZES.expandedIdle);
    expect(pillSize("compact", true, "general", full)).toEqual(SIZES.compact);
  });

  it("Alerts grows a row per alert, up to a limit", () => {
    expect(pillSize("settings", true, "alerts", { alertRows: 2 }).h).toBe(SETTINGS_HEIGHT.alerts + 2 * UPDATE_ROW_HEIGHT);
    expect(pillSize("settings", true, "alerts", { alertRows: 40 })).toEqual(
      pillSize("settings", true, "alerts", { alertRows: MAX_ALERT_ROWS }),
    );
    expect(pillSize("settings", true, "general", { alertRows: 2 }).h).toBe(SETTINGS_HEIGHT.general);
  });

  it("Behaviour grows a row per feature, up to a limit", () => {
    expect(pillSize("settings", true, "behaviour", { behaviourRows: 1 }).h).toBe(SETTINGS_HEIGHT.behaviour + UPDATE_ROW_HEIGHT);
    expect(pillSize("settings", true, "behaviour", { behaviourRows: 40 })).toEqual(
      pillSize("settings", true, "behaviour", { behaviourRows: MAX_BEHAVIOUR_ROWS }),
    );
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
        SETTINGS_HEIGHT.behaviour + MAX_BEHAVIOUR_ROWS * UPDATE_ROW_HEIGHT,
        SETTINGS_HEIGHT.alerts + MAX_ALERT_ROWS * UPDATE_ROW_HEIGHT,
        SETTINGS_HEIGHT.shortcuts + SHORTCUT_ACTIONS.length * SHORTCUT_WARN_HEIGHT,
      ),
    );
  });
});
