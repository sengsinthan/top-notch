import { motion } from "framer-motion";
import { useSleepLabel } from "../../hooks/useSleepTimer";
import { nextSleepTimer, useSleepStore, type SleepTimer } from "../../stores/sleepStore";
import { useMediaStore } from "../../stores/mediaStore";
import { SleepIcon } from "./icons";

function describeNext(next: SleepTimer | null): string {
  if (!next) return "turn the sleep timer off";
  return next.kind === "track" ? "pause at the end of this song" : `pause in ${next.minutes} minutes`;
}

/**
 * Sleep timer: each click picks the next choice (15, 30, 60 minutes, end of
 * this song, off). Shows the time left while it runs.
 */
export function SleepButton() {
  const timer = useSleepStore((s) => s.timer);
  const set = useSleepStore((s) => s.set);
  const label = useSleepLabel();
  const next = nextSleepTimer(timer, useMediaStore.getState().state, Date.now());
  const title = `Sleep timer${label ? `: ${label}` : ""}. Click to ${describeNext(next)}`;

  return (
    <motion.button
      type="button"
      className="sleep-button"
      data-on={timer !== null}
      aria-label={title}
      title={title}
      whileTap={{ scale: 0.9 }}
      onClick={(e) => {
        e.stopPropagation();
        set(nextSleepTimer(timer, useMediaStore.getState().state, Date.now()));
      }}
    >
      <SleepIcon size={13} />
      {label && <span className="tabular-nums">{label}</span>}
    </motion.button>
  );
}
