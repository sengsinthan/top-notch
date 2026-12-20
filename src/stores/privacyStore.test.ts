import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HUD_MS } from "./volumeStore";
import { indicator, micAlertText, micChanged, newlyStarted, startedText, usePrivacyStore } from "./privacyStore";

const none = { microphone: [], camera: [] };
const on = { present: true, muted: false };
const muted = { present: true, muted: true };

describe("indicator", () => {
  it("shows nothing while no app uses the microphone or camera", () => {
    expect(indicator(none, on, true)).toEqual({ dot: null, muted: false, label: "" });
  });

  it("is orange for the microphone and green for the camera", () => {
    expect(indicator({ microphone: ["Discord"], camera: [] }, on, true).dot).toBe("microphone");
    expect(indicator({ microphone: ["Microsoft Teams"], camera: ["Microsoft Teams"] }, on, true).dot).toBe("camera");
    expect(indicator({ microphone: [], camera: ["Windows Camera"] }, on, true).dot).toBe("camera");
  });

  it("shows the muted microphone instead of the orange dot while an app listens", () => {
    expect(indicator({ microphone: ["Zoom Meetings"], camera: [] }, muted, true)).toMatchObject({ dot: null, muted: true });
    // With the camera on as well, both show.
    expect(indicator({ microphone: ["Zoom Meetings"], camera: ["Zoom Meetings"] }, muted, true)).toMatchObject({
      dot: "camera",
      muted: true,
    });
  });

  it("doesn't remind of a muted microphone nobody is using", () => {
    expect(indicator(none, muted, true)).toMatchObject({ dot: null, muted: false });
    expect(indicator({ microphone: [], camera: ["Windows Camera"] }, muted, true).muted).toBe(false);
  });

  it("says who uses what", () => {
    expect(indicator({ microphone: ["Discord", "Microsoft Teams"], camera: ["Microsoft Teams"] }, on, true).label).toBe(
      "Microphone: Discord, Microsoft Teams · Camera: Microsoft Teams",
    );
    expect(indicator({ microphone: ["Discord"], camera: [] }, muted, true).label).toBe("Microphone (muted): Discord");
  });

  it("shows nothing when turned off in Settings", () => {
    expect(indicator({ microphone: ["Discord"], camera: ["Discord"] }, muted, false)).toEqual({ dot: null, muted: false, label: "" });
  });
});

describe("newlyStarted", () => {
  it("announces an app that has just started, the camera first", () => {
    expect(newlyStarted(none, { microphone: ["Discord"], camera: [] })).toEqual({ device: "microphone", app: "Discord" });
    expect(newlyStarted(none, { microphone: ["Microsoft Teams"], camera: ["Microsoft Teams"] })).toEqual({
      device: "camera",
      app: "Microsoft Teams",
    });
  });

  it("doesn't announce apps already in use, or apps stopping", () => {
    const teams = { microphone: ["Microsoft Teams"], camera: [] };
    expect(newlyStarted(teams, teams)).toBeNull();
    expect(newlyStarted(teams, none)).toBeNull();
    expect(newlyStarted(teams, { microphone: ["Discord", "Microsoft Teams"], camera: [] })).toEqual({
      device: "microphone",
      app: "Discord",
    });
  });
});

describe("microphone mute", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    usePrivacyStore.setState({ mic: null, micAlert: null, started: null });
  });
  afterEach(() => vi.useRealTimers());

  it("the shortcut mutes and unmutes at once, and says so", async () => {
    usePrivacyStore.setState({ mic: on });
    usePrivacyStore.getState().toggleMic();
    expect(usePrivacyStore.getState()).toMatchObject({ mic: muted, micAlert: "muted" });
    await vi.runAllTimersAsync();
    expect(usePrivacyStore.getState()).toMatchObject({ mic: muted, micAlert: null });

    usePrivacyStore.getState().toggleMic();
    expect(usePrivacyStore.getState()).toMatchObject({ mic: on, micAlert: "unmuted" });
  });

  it("says there is no microphone, and changes nothing", () => {
    usePrivacyStore.setState({ mic: { present: false, muted: false } });
    usePrivacyStore.getState().toggleMic();
    expect(usePrivacyStore.getState()).toMatchObject({ mic: { present: false, muted: false }, micAlert: "noMic" });
    vi.advanceTimersByTime(HUD_MS);
    expect(usePrivacyStore.getState().micAlert).toBeNull();
  });

  it("ignores Windows' reports while the shortcut's change is on its way", async () => {
    usePrivacyStore.setState({ mic: on });
    usePrivacyStore.getState().toggleMic();
    // A report from before the change arrives late: neither shown nor kept.
    expect(micChanged(on)).toBeNull();
    expect(usePrivacyStore.getState().mic).toEqual(muted);
    await vi.runAllTimersAsync();
    // Windows confirming the shortcut's own change: nothing more to show.
    expect(micChanged(muted)).toBeNull();
  });

  it("shows a mute made elsewhere (a mic key, Windows Settings)", () => {
    usePrivacyStore.setState({ mic: on });
    expect(micChanged(muted)).toBe("muted");
    expect(micChanged(on)).toBe("unmuted");
    expect(micChanged(on)).toBeNull();
  });

  it("doesn't announce the first reading, or a microphone plugged in or removed", () => {
    expect(micChanged(muted)).toBeNull();
    expect(micChanged({ present: false, muted: false })).toBeNull();
    expect(micChanged(on)).toBeNull();
    expect(usePrivacyStore.getState().mic).toEqual(on);
  });
});

describe("pop-up text", () => {
  it("reads naturally", () => {
    expect(micAlertText("muted")).toBe("Microphone muted");
    expect(micAlertText("unmuted")).toBe("Microphone on");
    expect(micAlertText("noMic")).toBe("No microphone");
    expect(startedText({ device: "camera", app: "Microsoft Teams" })).toBe("Microsoft Teams is using the camera");
    expect(startedText({ device: "microphone", app: "Discord" })).toBe("Discord is using the microphone");
  });
});
