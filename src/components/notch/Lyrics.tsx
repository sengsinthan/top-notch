import { AnimatePresence, motion } from "framer-motion";
import { useLyricLine } from "../../hooks/useLyrics";
import { useLyricsStore, useSyncedLines, type LyricsStatus } from "../../stores/lyricsStore";
import { useUiStore } from "../../stores/uiStore";
import type { LyricLine } from "../../utils/lyrics";
import { LyricsIcon } from "./icons";
import { EASE_OUT } from "./layout";

/** Whether the expanded player shows its lyrics panel right now (it is then SIZES.expandedLyrics tall: +52 px). */
export function useLyricsPanelShown(): boolean {
  const on = useUiStore((s) => s.settings.lyrics && s.settings.lyricsPanel);
  const lines = useSyncedLines();
  return on && lines !== null;
}

const LINE_MOTION = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -10 },
  transition: { duration: 0.35, ease: EASE_OUT },
} as const;

/** The line being sung, large, and the next one, dimmed; they slide up as the song moves on. */
export function LyricsPanel({ lines }: { lines: LyricLine[] }) {
  const { index, current, next } = useLyricLine(lines);
  return (
    <div className="lyrics-panel" aria-live="polite" aria-atomic="true">
      <div className="relative h-5 overflow-hidden">
        <AnimatePresence initial={false} mode="popLayout">
          <motion.div key={index} className="lyrics-current" {...LINE_MOTION}>
            {current || <BreakDots />}
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="relative mt-1 h-4 overflow-hidden" aria-hidden="true">
        <AnimatePresence initial={false} mode="popLayout">
          <motion.div key={index} className="lyrics-next" {...LINE_MOTION} transition={{ ...LINE_MOTION.transition, delay: 0.05 }}>
            {next}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/** Shown during an instrumental break or before the first line. */
function BreakDots() {
  return (
    <span className="lyrics-break" aria-label="Instrumental">
      <span />
      <span />
      <span />
    </span>
  );
}

export function lyricsButtonTitle(status: LyricsStatus, shown: boolean): string {
  switch (status) {
    case "loading":
      return "Looking for lyrics…";
    case "synced":
      return shown ? "Hide lyrics" : "Show lyrics";
    case "unsynced":
      return "Only unsynced lyrics were found for this song";
    case "instrumental":
      return "This song is instrumental";
    case "error":
      return "Couldn't reach the lyrics service";
    default:
      return "No lyrics found for this song";
  }
}

/** Toggles the lyrics panel; dimmed when this song has no synced lyrics. Hidden while lyrics are off. */
export function LyricsButton() {
  const enabled = useUiStore((s) => s.settings.lyrics);
  const panel = useUiStore((s) => s.settings.lyricsPanel);
  const update = useUiStore((s) => s.updateSettings);
  const status = useLyricsStore((s) => s.status);
  if (!enabled) return null;

  const available = status === "synced";
  const title = lyricsButtonTitle(status, panel);
  return (
    <motion.button
      type="button"
      className="icon-button lyrics-button"
      data-on={panel && available}
      data-unavailable={!available}
      data-loading={status === "loading"}
      aria-pressed={panel}
      aria-label={available ? title : `Lyrics. ${title}`}
      title={title}
      whileTap={{ scale: 0.88 }}
      onClick={(e) => {
        e.stopPropagation();
        update({ lyricsPanel: !panel });
      }}
    >
      <LyricsIcon size={16} />
    </motion.button>
  );
}
