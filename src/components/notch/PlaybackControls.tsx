import { AnimatePresence, motion } from "framer-motion";
import type { ReactNode } from "react";
import type { ControlSupport, MediaCommand } from "../../types/media";
import { NextIcon, PauseIcon, PlayIcon, PreviousIcon } from "./icons";

interface Props {
  playing: boolean;
  controls: ControlSupport;
  onCommand(c: MediaCommand): void;
}

export function PlaybackControls({ playing, controls, onCommand }: Props) {
  const canToggle = controls.toggle || (playing ? controls.pause : controls.play);
  return (
    <div className="flex items-center justify-center gap-5">
      <ControlButton label="Previous track" disabled={!controls.previous} onClick={() => onCommand({ type: "previous" })}>
        <PreviousIcon size={24} />
      </ControlButton>
      <ControlButton
        label={playing ? "Pause" : "Play"}
        disabled={!canToggle}
        onClick={() => onCommand({ type: "toggle" })}
        large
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
            {playing ? <PauseIcon size={30} /> : <PlayIcon size={30} />}
          </motion.span>
        </AnimatePresence>
      </ControlButton>
      <ControlButton label="Next track" disabled={!controls.next} onClick={() => onCommand({ type: "next" })}>
        <NextIcon size={24} />
      </ControlButton>
    </div>
  );
}

interface ButtonProps {
  label: string;
  disabled?: boolean;
  large?: boolean;
  onClick(): void;
  children: ReactNode;
}

export function ControlButton({ label, disabled, large, onClick, children }: ButtonProps) {
  const size = large ? 44 : 38;
  return (
    <motion.button
      type="button"
      className="control-button"
      style={{ width: size, height: size }}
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
