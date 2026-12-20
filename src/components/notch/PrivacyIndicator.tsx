import { AnimatePresence, motion } from "framer-motion";
import { indicator, usePrivacyStore } from "../../stores/privacyStore";
import { useUiStore } from "../../stores/uiStore";
import { MicIcon } from "./icons";

const pop = {
  initial: { opacity: 0, scale: 0.4 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.4 },
  transition: { type: "spring", stiffness: 500, damping: 30 },
} as const;

export function useIndicator() {
  const enabled = useUiStore((s) => s.settings.showMicCamera);
  const microphone = usePrivacyStore((s) => s.microphone);
  const camera = usePrivacyStore((s) => s.camera);
  const mic = usePrivacyStore((s) => s.mic);
  return indicator({ microphone, camera }, mic, enabled);
}

/**
 * A red crossed-out microphone while an app is listening but the microphone
 * is muted (Settings → Alerts → Microphone and camera).
 */
export function MicMutedBadge({ size = 12 }: { size?: number }) {
  const { muted, label } = useIndicator();
  return (
    <AnimatePresence initial={false}>
      {muted && (
        <motion.span key="muted" className="flex shrink-0" title={label} role="img" aria-label={label} {...pop}>
          <MicIcon off size={size} className="mic-muted" />
        </motion.span>
      )}
    </AnimatePresence>
  );
}

/** Orange while an app uses the microphone, green while one uses the camera. */
export function PrivacyDot({ className = "" }: { className?: string }) {
  const { dot, label } = useIndicator();
  return (
    <AnimatePresence initial={false}>
      {dot && (
        <motion.span
          key="dot"
          className={`privacy-dot ${className}`}
          data-device={dot}
          title={label}
          role="img"
          aria-label={label}
          {...pop}
        />
      )}
    </AnimatePresence>
  );
}
