import { AnimatePresence, motion } from "framer-motion";
import type { ReactNode } from "react";
import type { MediaCommand, RepeatMode } from "../../types/media";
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

/** Same spring as the main transport buttons. */
const SPRING = { type: "spring", stiffness: 500, damping: 30 } as const;

interface ShuffleProps {
  supported: boolean;
  on: boolean | null;
  onCommand(c: MediaCommand): void;
}

/** Left of "previous". Its slot is always there, so the controls never shift. */
export function ShuffleButton({ supported, on, onCommand }: ShuffleProps) {
  return (
    <ModeSlot show={supported}>
      <ModeButton
        label={on ? "Shuffle: on" : "Shuffle: off"}
        on={on === true}
        onClick={() => onCommand({ type: "shuffle", on: !on })}
      >
        <ShuffleIcon size={14} />
      </ModeButton>
    </ModeSlot>
  );
}

interface RepeatProps {
  supported: boolean;
  mode: RepeatMode | null;
  onCommand(c: MediaCommand): void;
}

/** Right of "next". Its slot is always there, so the controls never shift. */
export function RepeatButton({ supported, mode, onCommand }: RepeatProps) {
  const m = mode ?? "none";
  return (
    <ModeSlot show={supported}>
      <ModeButton label={REPEAT_LABEL[m]} on={m !== "none"} onClick={() => onCommand({ type: "repeat", mode: nextRepeat(mode) })}>
        <RepeatIcon size={14} one={m === "track"} />
      </ModeButton>
    </ModeSlot>
  );
}

/** A fixed-size space; the button fades in or out inside it when support changes. */
function ModeSlot({ show, children }: { show: boolean; children: ReactNode }) {
  return (
    <div className="mode-slot">
      <AnimatePresence initial={false}>
        {show && (
          <motion.div
            key="b"
            className="flex"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.6 }}
            transition={SPRING}
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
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
      // Press feedback only: growing on hover made neighbouring buttons wobble.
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
