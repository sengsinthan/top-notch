import { motion } from "framer-motion";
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

/** Shuffle and repeat; each shows only when the player supports it. */
export function ModeButtons({ controls, shuffle, repeat, onCommand }: Props) {
  const mode = repeat ?? "none";
  return (
    <>
      {controls.shuffle && (
        <ModeButton
          label={shuffle ? "Shuffle: on" : "Shuffle: off"}
          on={shuffle === true}
          onClick={() => onCommand({ type: "shuffle", on: !shuffle })}
        >
          <ShuffleIcon size={15} />
        </ModeButton>
      )}
      {controls.repeat && (
        <ModeButton
          label={REPEAT_LABEL[mode]}
          on={mode !== "none"}
          onClick={() => onCommand({ type: "repeat", mode: nextRepeat(repeat) })}
        >
          <RepeatIcon size={15} one={mode === "track"} />
        </ModeButton>
      )}
    </>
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
      whileTap={{ scale: 0.86 }}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {children}
    </motion.button>
  );
}
