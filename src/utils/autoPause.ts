import type { MediaCommand, MediaState } from "../types/media";

/** After a call, wait this long before playing on: joining one often lets go of the microphone for a moment. */
export const RESUME_AFTER_MS = 2000;
/** Just after it was paused, a player may still report that it's playing. */
const SETTLE_MS = 2000;

type Player = Pick<MediaState, "sessionId" | "status" | "controls">;

/**
 * Pauses the player by itself: when the headphones disconnect, and while an app
 * uses the microphone (a call), playing on afterwards.
 */
export function createAutoPause(player: () => Player, send: (command: MediaCommand) => void) {
  /** The player paused for a call, since when, and the apps that were using the microphone before it. */
  let call: { sessionId: string; since: number; before: string[] } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const pause = () => send({ type: player().controls.pause ? "pause" : "toggle" });
  const resume = () => {
    const { sessionId, status, controls } = player();
    if (call?.sessionId === sessionId && status === "paused") send({ type: controls.play ? "play" : "toggle" });
    call = null;
  };

  return {
    /** The apps using the microphone changed. Some always use it: only one that starts is a call. */
    micChanged(before: string[], now: string[]) {
      clearTimeout(timer);
      const { sessionId, status } = player();
      if (call) {
        const { before: always } = call;
        if (now.every((app) => always.includes(app))) timer = setTimeout(resume, RESUME_AFTER_MS);
      } else if (sessionId && status === "playing" && now.some((app) => !before.includes(app))) {
        call = { sessionId, since: Date.now(), before };
        pause();
      }
    },
    /** A player started playing. If it's the one paused for a call, that was by hand: leave it alone from here. */
    started(sessionId: string | null) {
      if (call?.sessionId === sessionId && Date.now() - call.since > SETTLE_MS) call = null;
    },
    outputLost() {
      // The end of a call mustn't start the music through the speakers either.
      call = null;
      if (player().status === "playing") pause();
    },
    /** Pausing during calls was turned off: whatever is paused stays so. */
    forgetCall() {
      call = null;
    },
  };
}
