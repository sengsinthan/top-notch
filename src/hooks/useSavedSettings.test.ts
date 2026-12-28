import { describe, expect, it } from "vitest";
import { AS_IS } from "../utils/arrangement";
import { readArrangements } from "./useSavedSettings";

describe("the arrangement in the Customise window", () => {
  it("is what the notch saved, or the usual one", () => {
    const widgets = { order: ["battery", "music"], hidden: ["battery"] };
    expect(readArrangements({ widgets, buttons: "damaged", theme: "light" })).toEqual({ widgets, buttons: AS_IS, icons: AS_IS });
    expect(readArrangements({})).toEqual({ widgets: AS_IS, buttons: AS_IS, icons: AS_IS });
  });
});
