import { describe, expect, it } from "vitest";
import { accentHint, displayOptions, dndHint, playerHint, shortcutInUse } from "./SettingsView";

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
  it("flags a shortcut another app has taken", () => {
    expect(shortcutInUse("Ctrl+Alt+ArrowRight", ["Ctrl+Alt+ArrowRight"])).toBe(true);
    expect(shortcutInUse("Ctrl+Alt+Space", ["Ctrl+Alt+ArrowRight"])).toBe(false);
    expect(shortcutInUse("", [""])).toBe(false);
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

describe("accentHint", () => {
  it("names the chosen accent under its label", () => {
    expect(accentHint("artwork")).toBe("Artwork");
    expect(accentHint("mono")).toBe("None");
    expect(accentHint("blue")).toBe("Blue");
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
