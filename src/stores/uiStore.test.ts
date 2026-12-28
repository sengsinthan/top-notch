import { describe, expect, it } from "vitest";
import { nameList, useUiStore } from "./uiStore";

describe("the whole song's lyrics", () => {
  it("stay through Settings, and close when the notch collapses", () => {
    const ui = useUiStore.getState();
    ui.setView("expanded");
    ui.setFullLyrics(true);
    ui.setView("settings");
    ui.setView("expanded");
    expect(useUiStore.getState().fullLyrics).toBe(true);
    ui.setView("compact");
    expect(useUiStore.getState().fullLyrics).toBe(false);
  });
  it("close for another widget", () => {
    const ui = useUiStore.getState();
    ui.setView("expanded");
    ui.setFullLyrics(true);
    ui.setWidget("battery");
    expect(useUiStore.getState()).toMatchObject({ widget: "battery", fullLyrics: false });
    ui.setWidget("music");
    ui.setView("compact");
  });
});

describe("nameList (saved player lists)", () => {
  it("keeps names and recovers them from objects", () => {
    expect(nameList(["Spotify", { id: "chrome", name: "Chrome" }])).toEqual(["Spotify", "Chrome"]);
  });
  it("drops anything that isn't a name, and duplicates", () => {
    expect(nameList(["Spotify", "", " ", 3, null, { id: 1 }, "Spotify"])).toEqual(["Spotify"]);
  });
  it("treats a missing or wrong-typed value as empty", () => {
    expect(nameList(undefined)).toEqual([]);
    expect(nameList("Spotify")).toEqual([]);
  });
});
