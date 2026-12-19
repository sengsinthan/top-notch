import { describe, expect, it } from "vitest";
import { displayOptions } from "./SettingsView";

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
