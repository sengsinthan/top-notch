import { describe, expect, it } from "vitest";
import { viewAfterDragLeave } from "./shelfStore";

describe("files dragged away without being dropped", () => {
  it("go back to where the drag opened the shelf from while it's empty", () => {
    expect(viewAfterDragLeave("compact", 0)).toBe("compact");
    expect(viewAfterDragLeave("expanded", 0)).toBe("expanded");
    expect(viewAfterDragLeave("settings", 0)).toBe("settings");
  });

  it("don't return to a track banner that has gone", () => {
    expect(viewAfterDragLeave("peek", 0)).toBe("compact");
  });

  it("leave a shelf with files open", () => {
    expect(viewAfterDragLeave("compact", 2)).toBeNull();
  });

  it("leave a shelf opened with its button open", () => {
    expect(viewAfterDragLeave(null, 0)).toBeNull();
  });
});
