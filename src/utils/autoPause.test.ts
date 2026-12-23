import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MediaCommand, MediaState } from "../types/media";
import { createAutoPause, RESUME_AFTER_MS } from "./autoPause";

const controls = { play: true, pause: true, toggle: true, next: true, previous: true, seek: true, shuffle: true, repeat: true };

describe("auto-pause", () => {
  let player: Pick<MediaState, "sessionId" | "status" | "controls">;
  let sent: string[];
  let auto: ReturnType<typeof createAutoPause>;

  beforeEach(() => {
    vi.useFakeTimers();
    player = { sessionId: "spotify", status: "playing", controls };
    sent = [];
    auto = createAutoPause(
      () => player,
      (c: MediaCommand) => {
        sent.push(c.type);
        player = { ...player, status: c.type === "play" ? "playing" : "paused" };
      },
    );
  });
  afterEach(() => vi.useRealTimers());

  it("pauses when a call starts and plays on a moment after it ends", () => {
    auto.micChanged([], ["Zoom"]);
    expect(sent).toEqual(["pause"]);
    auto.micChanged(["Zoom"], []);
    vi.advanceTimersByTime(RESUME_AFTER_MS - 1);
    expect(sent).toEqual(["pause"]);
    vi.advanceTimersByTime(1);
    expect(sent).toEqual(["pause", "play"]);
  });

  it("stays paused when the microphone is only let go for a moment", () => {
    auto.micChanged([], ["Teams"]);
    auto.micChanged(["Teams"], []);
    vi.advanceTimersByTime(RESUME_AFTER_MS / 2);
    auto.micChanged([], ["Teams"]);
    vi.advanceTimersByTime(RESUME_AFTER_MS * 5);
    expect(sent).toEqual(["pause"]);
    auto.micChanged(["Teams"], []);
    vi.advanceTimersByTime(RESUME_AFTER_MS);
    expect(sent).toEqual(["pause", "play"]);
  });

  it("isn't fooled by an app that always uses the microphone", () => {
    auto.micChanged(["Voice changer"], ["Voice changer", "Zoom"]);
    // A second app joins, and the first one leaves: still in a call.
    auto.micChanged(["Voice changer", "Zoom"], ["Recorder", "Voice changer"]);
    vi.advanceTimersByTime(RESUME_AFTER_MS);
    expect(sent).toEqual(["pause"]);
    auto.micChanged(["Recorder", "Voice changer"], ["Voice changer"]);
    vi.advanceTimersByTime(RESUME_AFTER_MS);
    expect(sent).toEqual(["pause", "play"]);
  });

  it("doesn't start music that wasn't playing before the call", () => {
    player.status = "paused";
    auto.micChanged([], ["Zoom"]);
    auto.micChanged(["Zoom"], []);
    vi.advanceTimersByTime(RESUME_AFTER_MS);
    expect(sent).toEqual([]);
  });

  it("leaves the music alone once it was started by hand during the call", () => {
    auto.micChanged([], ["Zoom"]);
    vi.advanceTimersByTime(60_000);
    auto.started("spotify");
    player.status = "paused"; // and paused by hand again
    auto.micChanged(["Zoom"], []);
    vi.advanceTimersByTime(RESUME_AFTER_MS);
    expect(sent).toEqual(["pause"]);
  });

  it("still plays on after a late report that the player was playing, or another player starting", () => {
    auto.micChanged([], ["Zoom"]);
    vi.advanceTimersByTime(100);
    auto.started("spotify");
    vi.advanceTimersByTime(60_000);
    auto.started("chrome");
    auto.micChanged(["Zoom"], []);
    vi.advanceTimersByTime(RESUME_AFTER_MS);
    expect(sent).toEqual(["pause", "play"]);
  });

  it("doesn't start another player after the call", () => {
    auto.micChanged([], ["Zoom"]);
    player = { ...player, sessionId: "chrome" };
    auto.micChanged(["Zoom"], []);
    vi.advanceTimersByTime(RESUME_AFTER_MS);
    expect(sent).toEqual(["pause"]);
  });

  it("pauses when the headphones disconnect, also for good during a call", () => {
    auto.outputLost();
    expect(sent).toEqual(["pause"]);
    auto.outputLost(); // nothing is playing now
    expect(sent).toEqual(["pause"]);

    player.status = "playing";
    auto.micChanged([], ["Zoom"]);
    auto.outputLost();
    auto.micChanged(["Zoom"], []);
    vi.advanceTimersByTime(RESUME_AFTER_MS);
    expect(sent).toEqual(["pause", "pause"]);
  });

  it("forgets the call when the setting is turned off", () => {
    auto.micChanged([], ["Zoom"]);
    auto.micChanged(["Zoom"], []);
    auto.forgetCall();
    vi.advanceTimersByTime(RESUME_AFTER_MS);
    expect(sent).toEqual(["pause"]);
  });

  it("toggles a player that can't be told to pause or play", () => {
    player.controls = { ...controls, play: false, pause: false };
    auto.micChanged([], ["Zoom"]);
    auto.micChanged(["Zoom"], []);
    vi.advanceTimersByTime(RESUME_AFTER_MS);
    expect(sent).toEqual(["toggle", "toggle"]);
  });
});
