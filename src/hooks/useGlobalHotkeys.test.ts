import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { MediaCommand } from "../types/media";
import { useMediaStore } from "../stores/mediaStore";
import { usePrivacyStore } from "../stores/privacyStore";
import { useSystemVolumeStore } from "../stores/systemVolumeStore";
import { useUiStore } from "../stores/uiStore";
import { HUD_MS, STEP, useVolumeStore } from "../stores/volumeStore";
import { runHotkey } from "./useGlobalHotkeys";

type MediaStoreSend = (c: MediaCommand) => Promise<void>;

const allControls = { play: true, pause: true, toggle: true, next: true, previous: false, seek: true, shuffle: true, repeat: true };

function withPlayer(sessionId: string | null) {
  const prev = useMediaStore.getState();
  useMediaStore.setState({ loaded: true, state: { ...prev.state, sessionId, controls: allControls } });
}

describe("runHotkey", () => {
  let send: Mock<MediaStoreSend>;
  let nudge: Mock<(sessionId: string, delta: number) => void>;

  beforeEach(() => {
    send = vi.fn<MediaStoreSend>().mockResolvedValue(undefined);
    nudge = vi.fn();
    useMediaStore.setState({ send });
    useVolumeStore.setState({ nudge });
    useUiStore.setState({ view: "compact" });
  });

  it("sends player commands the player supports", () => {
    withPlayer("spotify");
    runHotkey("toggle");
    runHotkey("next");
    runHotkey("previous"); // not supported by this player
    expect(send.mock.calls.map(([c]) => c.type)).toEqual(["toggle", "next"]);
  });

  it("does nothing without a player", () => {
    withPlayer(null);
    runHotkey("toggle");
    runHotkey("volumeUp");
    expect(send).not.toHaveBeenCalled();
    expect(nudge).not.toHaveBeenCalled();
  });

  it("changes the player's volume by one step", () => {
    withPlayer("spotify");
    runHotkey("volumeUp");
    runHotkey("volumeDown");
    expect(nudge.mock.calls).toEqual([
      ["spotify", STEP],
      ["spotify", -STEP],
    ]);
  });

  it("opens the notch with focus, and closes it again", () => {
    const focus = vi.fn();
    runHotkey("notch", focus);
    expect(useUiStore.getState().view).toBe("expanded");
    expect(focus).toHaveBeenCalledOnce();
    runHotkey("notch", focus);
    expect(useUiStore.getState().view).toBe("compact");
    expect(focus).toHaveBeenCalledOnce();
  });

  it("mutes the microphone, with or without a player", () => {
    const toggleMic = vi.fn();
    usePrivacyStore.setState({ toggleMic });
    withPlayer(null);
    runHotkey("micMute");
    expect(toggleMic).toHaveBeenCalledOnce();
  });
});

describe("system volume display", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("shows each change for a moment", () => {
    const { show } = useSystemVolumeStore.getState();
    show(0.4, false);
    expect(useSystemVolumeStore.getState()).toMatchObject({ visible: true, level: 0.4, muted: false });
    vi.advanceTimersByTime(HUD_MS - 100);
    show(0.45, true);
    vi.advanceTimersByTime(HUD_MS - 100);
    expect(useSystemVolumeStore.getState()).toMatchObject({ visible: true, muted: true });
    vi.advanceTimersByTime(200);
    expect(useSystemVolumeStore.getState().visible).toBe(false);
  });
});
