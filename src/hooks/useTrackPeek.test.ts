import { beforeEach, describe, expect, it, vi } from "vitest";

// Exercises the real track-change subscription against the real stores.
const memory = new Map<string, string>();
const storage = {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, v),
  removeItem: (k: string) => void memory.delete(k),
};
vi.stubGlobal("localStorage", storage);
vi.stubGlobal("window", { setTimeout, clearTimeout, localStorage: storage });

const { useMediaStore } = await import("../stores/mediaStore");
const { useUiStore, DEFAULT_SETTINGS } = await import("../stores/uiStore");
const { trackKey, watchTrackChanges: attachPeek } = await import("./useTrackPeek");

function state(title: string | null) {
  const base = useMediaStore.getState().state;
  return {
    ...base,
    sessionId: title ? "spotify" : null,
    track: title ? { title, artist: "Artist", album: "" } : null,
    status: "playing" as const,
  };
}

describe("track peek", () => {
  beforeEach(() => {
    useMediaStore.setState({ loaded: false, state: state(null) });
    useUiStore.setState({ view: "compact", fullscreen: false, settings: DEFAULT_SETTINGS });
  });

  it("keys on session, title and artist", () => {
    expect(trackKey(state(null))).toBeNull();
    expect(trackKey(state("A"))).not.toEqual(trackKey(state("B")));
  });

  it("does not peek for what is already playing at startup", () => {
    const off = attachPeek();
    useMediaStore.getState().applyState(state("A"));
    expect(useUiStore.getState().view).toBe("compact");
    off();
  });

  it("peeks on track change and when music starts", () => {
    const off = attachPeek();
    useMediaStore.getState().applyState(state(null));
    useMediaStore.getState().applyState(state("A"));
    expect(useUiStore.getState().view).toBe("peek");
    useUiStore.getState().setView("compact");
    useMediaStore.getState().applyState(state("B"));
    expect(useUiStore.getState().view).toBe("peek");
    off();
  });

  it("respects the setting, full screen and an open notch", () => {
    const off = attachPeek();
    useMediaStore.getState().applyState(state("A"));
    useUiStore.getState().updateSettings({ peekOnTrackChange: false });
    useMediaStore.getState().applyState(state("B"));
    expect(useUiStore.getState().view).toBe("compact");

    useUiStore.getState().updateSettings({ peekOnTrackChange: true });
    useUiStore.getState().setFullscreen(true);
    useMediaStore.getState().applyState(state("C"));
    expect(useUiStore.getState().view).toBe("compact");

    useUiStore.getState().setFullscreen(false);
    useUiStore.getState().setView("expanded");
    useMediaStore.getState().applyState(state("D"));
    expect(useUiStore.getState().view).toBe("expanded");
    off();
  });
});
