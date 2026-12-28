import { AnimatePresence, motion } from "framer-motion";
import { useMediaStore } from "../../stores/mediaStore";
import { useFeatureHud } from "../../features";
import type { HudContent } from "../../features/types";
import { useVolumeStore } from "../../stores/volumeStore";
import { VolumeIcon } from "./icons";

interface Props {
  /** Covers the whole pill when collapsed; a strip along the bottom when expanded. */
  full: boolean;
  /** The strip's height; the usual one covers the player's controls. */
  height?: number;
  accent: string | null;
  /** The player's volume can be shown (a player is open and the notch isn't in settings). */
  player: boolean;
}

/**
 * Shown while the player's volume is being changed (scroll or shortcut), and
 * for the pop-ups of the features in `src/features`. The player's volume wins,
 * as it is what the user is changing from the notch.
 */
export function VolumeHud({ full, height, accent, player }: Props) {
  const playerVisible = useVolumeStore((s) => s.visible) && player;
  const level = useVolumeStore((s) => s.level);
  const unavailable = useVolumeStore((s) => s.unavailable);
  const appName = useMediaStore((s) => s.state.appName);

  let content: Omit<HudContent, "priority"> | null = useFeatureHud();
  const volIcon = (level: number) => <VolumeIcon size={15} level={level} className="shrink-0 text-notch-fg/85" />;
  if (playerVisible) {
    const pct = level === null ? null : Math.round(level * 100);
    const noAudio = `No audio from ${appName ?? "this app"}`;
    content = unavailable
      ? { key: "player", label: noAudio, icon: volIcon(0), bar: null, text: noAudio }
      : {
          key: "player",
          label: pct === null ? `${appName ?? "Player"} volume` : `${appName ?? "Player"} volume ${pct}%`,
          icon: volIcon(level ?? 0.5),
          bar: level ?? 0,
          text: pct === null ? "" : `${pct}%`,
        };
  }

  return (
    <AnimatePresence>
      {content && (
        <motion.div
          key={content.key}
          className={`volume-hud ${full ? "volume-hud--full" : "volume-hud--strip"}`}
          style={{ height }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14, ease: "easeOut" }}
          role="status"
          aria-label={content.label}
        >
          {content.icon}
          {content.bar === null ? (
            <span className={`truncate ${content.tone ? `hud-${content.tone}` : content.bright ? "text-notch-fg" : "text-notch-muted"}`}>
              {content.text}
            </span>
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
