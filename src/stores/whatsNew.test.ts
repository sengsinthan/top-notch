import { describe, expect, it } from "vitest";
import { isNewerVersion, whatsNewVersion } from "./whatsNew";

describe("isNewerVersion", () => {
  it("compares x.y.z numerically", () => {
    expect(isNewerVersion("1.4.0", "1.3.2")).toBe(true);
    expect(isNewerVersion("1.10.0", "1.9.9")).toBe(true);
    expect(isNewerVersion("2.0.0", "1.99.99")).toBe(true);
    expect(isNewerVersion("1.3.2", "1.3.2")).toBe(false);
    expect(isNewerVersion("1.3.1", "1.3.2")).toBe(false);
  });

  it("ignores anything that isn't a plain version", () => {
    expect(isNewerVersion("dev", "1.0.0")).toBe(false);
    expect(isNewerVersion("1.4.0", "")).toBe(false);
    expect(isNewerVersion("1.4", "1.3.0")).toBe(false);
  });
});

describe("whatsNewVersion", () => {
  it("announces an update once", () => {
    expect(whatsNewVersion("1.4.0", "1.3.2")).toBe("1.4.0");
    expect(whatsNewVersion("1.4.0", "1.4.0")).toBeNull();
  });

  it("announces to people updating from before the feature existed", () => {
    expect(whatsNewVersion("1.4.0", "0.0.0")).toBe("1.4.0");
  });

  it("says nothing on a fresh install or before the version is known", () => {
    expect(whatsNewVersion("1.4.0", null)).toBeNull();
    expect(whatsNewVersion(null, "1.3.2")).toBeNull();
  });
});
