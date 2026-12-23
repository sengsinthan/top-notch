import { useEffect } from "react";
import { onOutputLost } from "../services/windowService";
import { useMediaStore } from "../stores/mediaStore";
import { useUiStore } from "../stores/uiStore";
import { createAutoPause } from "../utils/autoPause";

export const autoPause = createAutoPause(
  () => useMediaStore.getState().state,
  (command) => void useMediaStore.getState().send(command),
);

/**
 * Pauses the player when the headphones disconnect and during calls (Settings →
 * Behaviour). `usePrivacy` says when a call starts and ends. Mount once at the root.
 */
export function useAutoPause(): void {
  const duringCalls = useUiStore((s) => s.settings.pauseDuringCalls);
  useEffect(() => {
    if (!duringCalls) autoPause.forgetCall();
  }, [duringCalls]);

  useEffect(() => {
    const offMedia = useMediaStore.subscribe(({ state }, { state: prev }) => {
      if (state.status === "playing" && prev.status !== "playing") autoPause.started(state.sessionId);
    });
    const offOutput = onOutputLost(() => {
      if (useUiStore.getState().settings.pauseOnDisconnect) autoPause.outputLost();
    });
    return () => {
      offMedia();
      offOutput.then((f) => f());
    };
  }, []);
}
