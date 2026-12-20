import { describe, expect, it } from "vitest";
import { KNOWN_PLAYERS_LIMIT, playerRows, rememberPlayers } from "./usePlayers";

describe("rememberPlayers", () => {
  it("puts open players first without duplicates", () => {
    expect(rememberPlayers(["Chrome", "Spotify"], ["Spotify"])).toEqual(["Spotify", "Chrome"]);
  });
  it("keeps only the most recent", () => {
    const known = Array.from({ length: KNOWN_PLAYERS_LIMIT }, (_, i) => `App ${i}`);
    const next = rememberPlayers(known, ["New"]);
    expect(next).toHaveLength(KNOWN_PLAYERS_LIMIT);
    expect(next[0]).toBe("New");
    expect(next).not.toContain(`App ${KNOWN_PLAYERS_LIMIT - 1}`);
  });
});

describe("playerRows", () => {
  it("lists open apps, then remembered ones, with their state", () => {
    expect(playerRows(["Chrome", "VLC"], ["Spotify", "Chrome"], ["Spotify"], ["Chrome"])).toEqual([
      { name: "Spotify", open: true, playing: true, ignored: false },
      { name: "Chrome", open: true, playing: false, ignored: true },
      { name: "VLC", open: false, playing: false, ignored: false },
    ]);
  });
  it("keeps an ignored app that is no longer remembered, so it can be shown again", () => {
    expect(playerRows([], [], [], ["Edge"])).toEqual([{ name: "Edge", open: false, playing: false, ignored: true }]);
  });
});
