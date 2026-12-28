import { AnimatePresence, motion } from "framer-motion";
import type { ReactNode } from "react";
import type { ControlSupport, MediaCommand } from "../../types/media";
import { NextIcon, PauseIcon, PlayIcon, PreviousIcon, SkipIcon } from "./icons";

const SKIP_MS = 10_000;

interface Props {
  playing: boolean;
  controls: ControlSupport;
  /** Moves this far within the track; undefined when the player can't. */
  onSkip?(ms: number): void;
  onCommand(c: MediaCommand): void;
}

/** Where the player can't change track (many videos and podcasts), that button skips 10 seconds instead. */
export function PlaybackControls({ playing, controls, onSkip, onCommand }: Props) {
  return (
    <div className="flex items-center justify-center gap-4">
      {onSkip && !controls.previous ? (
        <ControlButton label="Back 10 seconds" onClick={() => onSkip(-SKIP_MS)}>
          <SkipIcon back size={24} />
        </ControlButton>
      ) : (
        <ControlButton label="Previous track" disabled={!controls.previous} onClick={() => onCommand({ type: "previous" })}>
          <PreviousIcon size={24} />
        </ControlButton>
      )}
      <PlayPauseButton playing={playing} controls={controls} onCommand={onCommand} />
      {onSkip && !controls.next ? (
        <ControlButton label="Forward 10 seconds" onClick={() => onSkip(SKIP_MS)}>
          <SkipIcon size={24} />
        </ControlButton>
      ) : (
        <ControlButton label="Next track" disabled={!controls.next} onClick={() => onCommand({ type: "next" })}>
          <NextIcon size={24} />
        </ControlButton>
      )}
    </div>
  );
}

/** `small`: in the row of the music's widget while another one is open. */
export function PlayPauseButton({ playing, controls, onCommand, small }: Pick<Props, "playing" | "controls" | "onCommand"> & { small?: boolean }) {
  const canToggle = controls.toggle || (playing ? controls.pause : controls.play);
  const icon = small ? 18 : 30;
  return (
    <ControlButton
      label={playing ? "Pause" : "Play"}
      disabled={!canToggle}
      onClick={() => onCommand({ type: "toggle" })}
      size={small ? "small" : "large"}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={playing ? "pause" : "play"}
          className="flex"
          initial={{ opacity: 0, scale: 0.5, rotate: -30 }}
          animate={{ opacity: 1, scale: 1, rotate: 0 }}
          exit={{ opacity: 0, scale: 0.5, rotate: 30 }}
          transition={{ duration: 0.2 }}
        >
          {playing ? <PauseIcon size={icon} /> : <PlayIcon size={icon} />}
        </motion.span>
      </AnimatePresence>
    </ControlButton>
  );
}

const SIZES = { large: 44, normal: 38, small: 30 };

interface ButtonProps {
  label: string;
  disabled?: boolean;
  size?: keyof typeof SIZES;
  onClick(): void;
  children: ReactNode;
}

export function ControlButton({ label, disabled, size = "normal", onClick, children }: ButtonProps) {
  return (
    <motion.button
      type="button"
      className="control-button"
      style={{ width: SIZES[size], height: SIZES[size] }}
      aria-label={label}
      title={label}
      disabled={disabled}
      whileHover={disabled ? undefined : { scale: 1.08 }}
      whileTap={disabled ? undefined : { scale: 0.86 }}
      transition={{ type: "spring", stiffness: 500, damping: 30 }}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {children}
    </motion.button>
  );
}
