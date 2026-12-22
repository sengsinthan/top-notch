import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createVolumeStore, HUD_MS, STEP, wheelStep, type VolumeApi } from "./volumeStore";

/** A fake app volume that records every set request. */
function fakeApp(initial: number | null) {
  let level = initial;
  const sets: number[] = [];
  const api: VolumeApi = async (_id, next) => {
    if (level === null) return null;
    if (next !== undefined) {
      sets.push(next);
      level = next;
    }
    return level;
  };
  return { api, sets, level: () => level };
}

const settle = () => vi.advanceTimersByTimeAsync(0);

describe("wheelStep", () => {
  it("gives 5 % per notch, up when scrolling up", () => {
    expect(wheelStep(-100, 0)).toBeCloseTo(STEP);
    expect(wheelStep(100, 0)).toBeCloseTo(-STEP);
    expect(wheelStep(-3, 1)).toBeCloseTo(STEP);
  });
  it("is proportional for trackpads and capped for big jumps", () => {
    expect(wheelStep(-10, 0)).toBeCloseTo(STEP / 10);
    expect(wheelStep(-1000, 0)).toBeCloseTo(2 * STEP);
  });
});

describe("volume store", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("reads first, then applies scroll that arrived meanwhile", async () => {
    const app = fakeApp(0.5);
    const store = createVolumeStore(app.api);
    store.getState().nudge("spotify", 0.05);
    store.getState().nudge("spotify", 0.05);
    expect(store.getState()).toMatchObject({ visible: true, level: null });
    await settle();
    expect(store.getState().level).toBeCloseTo(0.6);
    expect(app.level()).toBeCloseTo(0.6);
  });

  it("coalesces a fast scroll and always ends at the latest level", async () => {
    const app = fakeApp(0.5);
    const store = createVolumeStore(app.api);
    store.getState().nudge("spotify", 0);
    await settle();
    for (let i = 0; i < 6; i++) store.getState().nudge("spotify", -0.05);
    expect(store.getState().level).toBeCloseTo(0.2);
    await settle();
    expect(app.sets.length).toBeLessThan(6);
    expect(app.level()).toBeCloseTo(0.2);
  });

  it("clamps to 0–100 %", async () => {
    const app = fakeApp(0.95);
    const store = createVolumeStore(app.api);
    store.getState().nudge("spotify", 0.1);
    await settle();
    expect(app.level()).toBe(1);
    for (let i = 0; i < 30; i++) store.getState().nudge("spotify", -0.1);
    await settle();
    expect(app.level()).toBe(0);
  });

  it("reports apps without audio and hides after a pause", async () => {
    const store = createVolumeStore(fakeApp(null).api);
    store.getState().nudge("spotify", 0.05);
    await settle();
    expect(store.getState()).toMatchObject({ visible: true, unavailable: true, level: null });
    await vi.advanceTimersByTimeAsync(HUD_MS + 10);
    expect(store.getState().visible).toBe(false);
  });

  /** Players whose answers come when the test says so. */
  function slowApps(levels: Record<string, number>) {
    const waiting: Array<() => void> = [];
    const api: VolumeApi = (id, next) =>
      new Promise((resolve) => {
        waiting.push(() => {
          if (next !== undefined) levels[id] = next;
          resolve(levels[id]);
        });
      });
    const answer = async () => {
      waiting.shift()?.();
      await settle();
    };
    return { api, levels, answer, waiting };
  }

  it("keeps the first step after switching player while the old one is being read", async () => {
    const apps = slowApps({ spotify: 0.5, chrome: 0.8 });
    const store = createVolumeStore(apps.api);
    store.getState().nudge("spotify", 0.05);
    store.getState().nudge("chrome", 0.05);
    while (apps.waiting.length > 0) await apps.answer();
    expect(apps.levels.chrome).toBeCloseTo(0.85);
    expect(store.getState().level).toBeCloseTo(0.85);
    expect(apps.levels.spotify).toBe(0.5);
  });

  it("keeps the first step after switching player while the old one is being set", async () => {
    const apps = slowApps({ spotify: 0.5, chrome: 0.8 });
    const store = createVolumeStore(apps.api);
    store.getState().nudge("spotify", 0.05);
    await apps.answer(); // read; its change is on the way now
    store.getState().nudge("chrome", 0.05);
    // Chrome's read is answered before Spotify's change.
    apps.waiting.push(apps.waiting.shift()!);
    while (apps.waiting.length > 0) await apps.answer();
    expect(apps.levels).toEqual({ spotify: 0.55, chrome: 0.85 });
  });

  it("re-reads the level on the next scroll (picks up outside changes)", async () => {
    const app = fakeApp(0.5);
    const store = createVolumeStore(app.api);
    store.getState().nudge("spotify", 0.05);
    await settle();
    await vi.advanceTimersByTimeAsync(HUD_MS + 10);
    // Changed in the Windows mixer meanwhile:
    await app.api("spotify", 0.2);
    store.getState().nudge("spotify", 0.05);
    await settle();
    expect(app.level()).toBeCloseTo(0.25);
  });
});
