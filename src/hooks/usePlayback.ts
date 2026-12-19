import { useEffect, useState } from "react";
import { useMediaStore } from "../stores/mediaStore";
import { positionAt } from "../utils/timeline";

/**
 * Live playback position. Ticks locally (no backend polling) only while
 * `active` and playing; otherwise it re-renders only on state changes.
 */
export function usePlayback(active: boolean, intervalMs = 250) {
  const timeline = useMediaStore((s) => s.state.timeline);
  const status = useMediaStore((s) => s.state.status);
  const rate = useMediaStore((s) => s.state.playbackRate);
  const [now, setNow] = useState(() => Date.now());

  const ticking = active && status === "playing" && timeline !== null;
  useEffect(() => {
    setNow(Date.now());
    if (!ticking) return;
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [ticking, intervalMs, timeline]);

  const durationMs = timeline?.durationMs ?? 0;
  const positionMs = positionAt(timeline, status, rate, now);
  return {
    positionMs,
    durationMs,
    progress: durationMs > 0 ? positionMs / durationMs : 0,
    hasTimeline: timeline !== null,
    isPlaying: status === "playing",
  };
}
