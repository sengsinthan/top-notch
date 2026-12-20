import { AnimatePresence, motion } from "framer-motion";
import type { ReactNode } from "react";
import type { ControlSupport, MediaCommand, RepeatMode } from "../../types/media";
import { RepeatIcon, ShuffleIcon } from "./icons";

/** Repeat cycles off → all → this track → off, like most players. */
export function nextRepeat(mode: RepeatMode | null): RepeatMode {
  if (mode === "list") return "track";
  if (mode === "track") return "none";
  return "list";
}

const REPEAT_LABEL: Record<RepeatMode, string> = {
  none: "Repeat: off",
  list: "Repeat: all",
  track: "Repeat: this track",
};

interface Props {
  controls: ControlSupport;
  shuffle: boolean | null;
  repeat: RepeatMode | null;
  onCommand(c: MediaCommand): void;
}

/** Same spring as the main transport buttons. */
const SPRING = { type: "spring", stiffness: 500, damping: 30 } as const;

/** Shuffle and repeat; each shows only when the player supports it. */
export function ModeButtons({ controls, shuffle, repeat, onCommand }: Props) {
  const mode = repeat ?? "none";
  return (
    <AnimatePresence initial={false}>
      {controls.shuffle && (
        <ModeButton
          key="shuffle"
          label={shuffle ? "Shuffle: on" : "Shuffle: off"}
          on={shuffle === true}
          onClick={() => onCommand({ type: "shuffle", on: !shuffle })}
        >
          <ShuffleIcon size={15} />
        </ModeButton>
      )}
      {controls.repeat && (
        <ModeButton
          key="repeat"
          label={REPEAT_LABEL[mode]}
          on={mode !== "none"}
          onClick={() => onCommand({ type: "repeat", mode: nextRepeat(repeat) })}
        >
          <RepeatIcon size={15} one={mode === "track"} />
        </ModeButton>
      )}
    </AnimatePresence>
  );
}

function ModeButton({ label, on, onClick, children }: { label: string; on: boolean; onClick(): void; children: ReactNode }) {
  return (
    <motion.button
      type="button"
      className="icon-button mode-button"
      data-on={on}
      aria-label={label}
      aria-pressed={on}
      title={label}
      // Fades and scales in or out when the player gains or loses support.
      initial={{ opacity: 0, scale: 0.6 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.6 }}
      whileHover={{ scale: 1.08 }}
      whileTap={{ scale: 0.86 }}
      transition={SPRING}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {children}
      <motion.span
        className="mode-dot"
        aria-hidden="true"
        initial={false}
        animate={{ opacity: on ? 1 : 0, scale: on ? 1 : 0 }}
        transition={SPRING}
      />
    </motion.button>
  );
}
