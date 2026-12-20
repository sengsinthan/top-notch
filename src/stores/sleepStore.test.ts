import { describe, expect, it } from "vitest";
import type { MediaState } from "../types/media";
import { FADE_MS, fadeLevel, nextSleepTimer, sleepLabel, sleepRemaining, songKey } from "./sleepStore";

const NOW = 1_000_000;

function state(over: Partial<MediaState> = {}): MediaState {
  return {
    available: true,
    error: null,
    sessionId: "s",
    appName: "Spotify",
    pinned: false,
    track: { title: "Song", artist: "Artist", album: "" },
    artworkId: null,
    status: "playing",
    playbackRate: 1,
    controls: { play: true, pause: true, toggle: true, next: true, previous: true, seek: true, shuffle: false, repeat: false },
    shuffle: null,
    repeat: null,
    timeline: { positionMs: 60_000, durationMs: 200_000, capturedAtMs: NOW },
    sessions: [],
    apps: [],
    ...over,
  };
}

describe("nextSleepTimer", () => {
  it("cycles 15, 30, 60 minutes, end of song, off", () => {
    const s = state();
    const t1 = nextSleepTimer(null, s, NOW);
    expect(t1).toEqual({ kind: "minutes", minutes: 15, endsAt: NOW + 15 * 60_000 });
    const t2 = nextSleepTimer(t1, s, NOW);
    const t3 = nextSleepTimer(t2, s, NOW);
    expect(t3).toMatchObject({ kind: "minutes", minutes: 60 });
    const t4 = nextSleepTimer(t3, s, NOW);
    expect(t4).toEqual({ kind: "track", trackKey: songKey(s) });
    expect(nextSleepTimer(t4, s, NOW)).toBeNull();
  });
  it("skips end of song when the song's length isn't known", () => {
    const s = state({ timeline: null });
    expect(nextSleepTimer({ kind: "minutes", minutes: 60, endsAt: 0 }, s, NOW)).toBeNull();
  });
});

describe("sleepRemaining", () => {
  it("counts down minutes", () => {
    expect(sleepRemaining({ kind: "minutes", minutes: 15, endsAt: NOW + 5000 }, state(), NOW)).toBe(5000);
    expect(sleepRemaining({ kind: "minutes", minutes: 15, endsAt: NOW - 5 }, state(), NOW)).toBe(0);
  });
  it("counts down to the end of the song, and pauses when the song changes", () => {
    const s = state();
    const timer = { kind: "track" as const, trackKey: songKey(s)! };
    expect(sleepRemaining(timer, s, NOW + 40_000)).toBe(100_000);
    expect(sleepRemaining(timer, state({ track: { title: "Next", artist: "Artist", album: "" } }), NOW)).toBe(0);
    expect(sleepRemaining(timer, state({ status: "paused" }), NOW)).toBeNull();
  });
});

describe("fadeLevel and sleepLabel", () => {
  it("fades the volume over the last seconds", () => {
    expect(fadeLevel(0.8, FADE_MS + 1000)).toBe(0.8);
    expect(fadeLevel(0.8, FADE_MS / 2)).toBeCloseTo(0.4);
    expect(fadeLevel(0.8, 0)).toBe(0);
  });
  it("shows the time left briefly", () => {
    const minutes = { kind: "minutes" as const, minutes: 15, endsAt: 0 };
    expect(sleepLabel(minutes, 14 * 60_000 + 1)).toBe("15m");
    expect(sleepLabel(minutes, 45_000)).toBe("45s");
    const track = { kind: "track" as const, trackKey: "k" };
    expect(sleepLabel(track, 120_000)).toBe("End of song");
    expect(sleepLabel(track, null)).toBe("End of song");
    expect(sleepLabel(track, 30_000)).toBe("30s");
  });
});
