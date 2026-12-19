import type { PlaybackStatus, Timeline } from "../types/media";

/** Current position, extrapolated from the last native observation while playing. */
export function positionAt(
  timeline: Timeline | null,
  status: PlaybackStatus,
  rate: number,
  nowMs: number,
): number {
  if (!timeline) return 0;
  let pos = timeline.positionMs;
  if (status === "playing") {
    pos += Math.max(0, nowMs - timeline.capturedAtMs) * (rate > 0 ? rate : 1);
  }
  return Math.min(Math.max(pos, 0), timeline.durationMs);
}
