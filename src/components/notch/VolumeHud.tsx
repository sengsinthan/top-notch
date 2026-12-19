import { AnimatePresence, motion } from "framer-motion";
import { useMediaStore } from "../../stores/mediaStore";
import { useVolumeStore } from "../../stores/volumeStore";
import { VolumeIcon } from "./icons";

interface Props {
  /** Covers the whole pill when collapsed; a strip along the bottom when expanded. */
  full: boolean;
  accent: string | null;
}

/** Shown while scrolling over the notch to change the player's volume. */
export function VolumeHud({ full, accent }: Props) {
  const visible = useVolumeStore((s) => s.visible);
  const level = useVolumeStore((s) => s.level);
  const unavailable = useVolumeStore((s) => s.unavailable);
  const appName = useMediaStore((s) => s.state.appName);
  const pct = level === null ? null : Math.round(level * 100);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          className={`volume-hud ${full ? "volume-hud--full" : "volume-hud--strip"}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14, ease: "easeOut" }}
          role="status"
          aria-label={unavailable ? `No audio from ${appName ?? "this app"}` : pct === null ? "Volume" : `Volume ${pct}%`}
        >
          <VolumeIcon size={15} level={unavailable ? 0 : (level ?? 0.5)} className="shrink-0 text-notch-fg/85" />
          {unavailable ? (
            <span className="truncate text-notch-muted">No audio from {appName ?? "this app"}</span>
          ) : (
            <>
              <div className="volume-track">
                <div
                  className="volume-fill"
                  style={{ transform: `scaleX(${level ?? 0})`, background: accent ?? undefined }}
                />
              </div>
              <span className="volume-pct">{pct === null ? "" : `${pct}%`}</span>
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
