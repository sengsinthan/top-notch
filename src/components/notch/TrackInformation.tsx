import { AnimatePresence, motion } from "framer-motion";
import type { TrackInfo } from "../../types/media";
import { EASE_OUT } from "./layout";
import { Marquee } from "./Marquee";

interface Props {
  track: TrackInfo | null;
  appName: string | null;
  active: boolean;
}

export function TrackInformation({ track, appName, active }: Props) {
  const title = track?.title || appName || "Unknown title";
  const subtitle = track?.artist || track?.album || (track?.title ? appName : null) || "";
  return (
    <div className="relative min-w-0 flex-1" aria-live="polite">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={`${title}\u0000${subtitle}`}
          initial={{ opacity: 0, y: 8, filter: "blur(3px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: -8, filter: "blur(3px)" }}
          transition={{ duration: 0.32, ease: EASE_OUT }}
        >
          <Marquee text={title} active={active} className="text-[15px] font-semibold leading-5 text-notch-fg" />
          {subtitle && (
            <Marquee text={subtitle} active={active} className="mt-0.5 text-[13px] leading-5 text-notch-muted" />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
