import { describe, expect, it } from "vitest";
import { displayOptions, dndHint, playerHint, SHORTCUTS, shortcutInUse } from "./SettingsView";

const displays = [
  { id: "\\\\.\\DISPLAY1", label: "Display 1 · 1920×1080", primary: true },
  { id: "\\\\.\\DISPLAY2", label: "Display 2 · 2560×1440", primary: false },
];

describe("displayOptions", () => {
  it("lists main display, follow mouse, then the other monitors", () => {
    expect(displayOptions(displays, "primary").map(([id]) => id)).toEqual([
      "primary",
      "cursor",
      "\\\\.\\DISPLAY2",
    ]);
  });

  it("keeps a chosen monitor that is unplugged, so the choice isn't lost", () => {
    const options = displayOptions(displays, "\\\\.\\DISPLAY3");
    expect(options[options.length - 1]).toEqual(["\\\\.\\DISPLAY3", "Display not connected"]);
  });

  it("works before the monitor list has loaded", () => {
    expect(displayOptions([], "cursor").map(([id]) => id)).toEqual(["primary", "cursor"]);
  });
});

describe("shortcuts list", () => {
  it("flags a shortcut when another app has taken any of its keys", () => {
    expect(shortcutInUse(["Left", "Right"], ["Ctrl+Alt+Right"])).toBe(true);
    expect(shortcutInUse(["Space"], ["Ctrl+Alt+Right"])).toBe(false);
    expect(shortcutInUse(["N"], [])).toBe(false);
  });

  it("lists every key Rust registers", () => {
    const keys = SHORTCUTS.flatMap((s) => s.keys).sort();
    expect(keys).toEqual(["Down", "Left", "N", "Right", "Space", "Up"]);
  });
});

describe("playerHint", () => {
  const row = { name: "Spotify", open: true, playing: false, ignored: false };
  it("says whether the player is playing, open or hidden", () => {
    expect(playerHint({ ...row, playing: true })).toBe("Playing now");
    expect(playerHint(row)).toBe("Open");
    expect(playerHint({ ...row, open: false })).toBe("Not open");
    expect(playerHint({ ...row, ignored: true })).toBe("Open, hidden from the notch");
    expect(playerHint({ ...row, open: false, ignored: true })).toBe("Hidden from the notch");
  });
});

describe("dndHint", () => {
  it("says whether Do Not Disturb is on, and how", () => {
    expect(dndHint("off", false, false)).toBe("Pause the notch's pop-ups");
    expect(dndHint("windows", false, false)).toBe("Follows Windows");
    expect(dndHint("windows", null, false)).toBe("Not readable on this PC");
    expect(dndHint("windows", true, true)).toBe("On now · pop-ups paused");
    expect(dndHint("scheduled", false, false)).toBe("Off until quiet hours");
    expect(dndHint("scheduled", false, true)).toBe("On now · pop-ups paused");
  });
});
