import { AnimatePresence, motion } from "framer-motion";
import { useMediaStore } from "../../stores/mediaStore";
import { useSystemVolumeStore } from "../../stores/systemVolumeStore";
import { useVolumeStore } from "../../stores/volumeStore";
import { VolumeIcon } from "./icons";

interface Props {
  /** Covers the whole pill when collapsed; a strip along the bottom when expanded. */
  full: boolean;
  accent: string | null;
  /** The player's volume can be shown (a player is open and the notch isn't in settings). */
  player: boolean;
}

/**
 * Shown while the player's volume is being changed (scroll or shortcut), and
 * when the system volume changes. The player's volume wins while both are
 * showing, as it is what the user is changing from the notch.
 */
export function VolumeHud({ full, accent, player }: Props) {
  const playerVisible = useVolumeStore((s) => s.visible) && player;
  const level = useVolumeStore((s) => s.level);
  const unavailable = useVolumeStore((s) => s.unavailable);
  const appName = useMediaStore((s) => s.state.appName);
  const system = useSystemVolumeStore();

  let content: { key: string; label: string; icon: number; bar: number | null; text: string } | null = null;
  if (playerVisible) {
    const pct = level === null ? null : Math.round(level * 100);
    const noAudio = `No audio from ${appName ?? "this app"}`;
    content = unavailable
      ? { key: "player", label: noAudio, icon: 0, bar: null, text: noAudio }
      : {
          key: "player",
          label: pct === null ? `${appName ?? "Player"} volume` : `${appName ?? "Player"} volume ${pct}%`,
          icon: level ?? 0.5,
          bar: level ?? 0,
          text: pct === null ? "" : `${pct}%`,
        };
  } else if (system.visible) {
    const pct = Math.round(system.level * 100);
    content = {
      key: "system",
      label: system.muted ? "System volume muted" : `System volume ${pct}%`,
      icon: system.muted ? 0 : system.level,
      bar: system.muted ? 0 : system.level,
      text: system.muted ? "Muted" : `${pct}%`,
    };
  }

  return (
    <AnimatePresence>
      {content && (
        <motion.div
          key={content.key}
          className={`volume-hud ${full ? "volume-hud--full" : "volume-hud--strip"}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14, ease: "easeOut" }}
          role="status"
          aria-label={content.label}
        >
          <VolumeIcon size={15} level={content.icon} className="shrink-0 text-notch-fg/85" />
          {content.bar === null ? (
            <span className="truncate text-notch-muted">{content.text}</span>
          ) : (
            <>
              <div className="volume-track">
                <div
                  className="volume-fill"
                  style={{ transform: `scaleX(${content.bar})`, background: accent ?? undefined }}
                />
              </div>
              <span className="volume-pct">{content.text}</span>
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
