import { describe, expect, it } from "vitest";
import { AS_IS, cleanArrangement, moved, movedPast, ordered, withOrder, withShown } from "./arrangement";

describe("arranging the notch's buttons and icons", () => {
  it("follows the user's order, with new ones last", () => {
    expect(ordered(["a", "b", "c"], AS_IS)).toEqual(["a", "b", "c"]);
    expect(ordered(["a", "b", "new"], { order: ["b", "gone", "a"], hidden: [] })).toEqual(["b", "a", "new"]);
  });

  it("remembers ones that are away", () => {
    expect(withOrder({ order: ["a", "away", "b"], hidden: ["a"] }, ["b", "a"])).toEqual({ order: ["b", "a", "away"], hidden: ["a"] });
  });

  it("shows and hides", () => {
    const hidden = withShown(AS_IS, "a", false);
    expect(hidden.hidden).toEqual(["a"]);
    expect(withShown(hidden, "a", false).hidden).toEqual(["a"]);
    expect(withShown(hidden, "a", true).hidden).toEqual([]);
  });

  it("moves one place, and stops at the ends", () => {
    expect(moved(["a", "b", "c"], "c", -1)).toEqual(["a", "c", "b"]);
    expect(moved(["a", "b", "c"], "a", -1)).toEqual(["a", "b", "c"]);
    expect(moved(["a", "b", "c"], "c", 1)).toEqual(["a", "b", "c"]);
  });

  it("drags past the next one that shows", () => {
    expect(movedPast(["a", "unseen", "b"], "b", "a", "left")).toEqual(["b", "a", "unseen"]);
    expect(movedPast(["a", "unseen", "b"], "a", "b", "right")).toEqual(["unseen", "b", "a"]);
    expect(movedPast(["a", "b"], "a", "gone", "right")).toEqual(["a", "b"]);
  });

  it("survives damaged saved data", () => {
    expect(cleanArrangement(undefined)).toEqual(AS_IS);
    expect(cleanArrangement({ order: "a", hidden: ["a", 3, null, "a"] })).toEqual({ order: [], hidden: ["a"] });
  });
});
