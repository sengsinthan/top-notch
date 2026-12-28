import { AnimatePresence, motion } from "framer-motion";
import { useLyricLine } from "../../hooks/useLyrics";
import { useLyricsStore, useSyncedLines, type LyricsStatus } from "../../stores/lyricsStore";
import { useMediaStore } from "../../stores/mediaStore";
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

/**
 * The line being sung, large, and the next one, dimmed; they slide up as the song
 * moves on. A click opens the whole song.
 */
export function LyricsPanel({ lines }: { lines: LyricLine[] }) {
  const { index, current, next } = useLyricLine(lines);
  const setFullLyrics = useUiStore((s) => s.setFullLyrics);
  return (
    <button type="button" className="lyrics-panel" title="Show all the lyrics" onClick={() => setFullLyrics(true)}>
      <div className="relative h-5 overflow-hidden" aria-live="polite" aria-atomic="true">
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
    </button>
  );
}

/** Shown during an instrumental break or before the first line. */
export function BreakDots() {
  return (
    <span className="lyrics-break" aria-label="Instrumental">
      <span />
      <span />
      <span />
    </span>
  );
}

/** What the lyrics button does, or why there are no lyrics. */
export function lyricsButtonTitle(status: LyricsStatus, shown: boolean): string {
  switch (status) {
    case "loading":
      return "Looking for lyrics…";
    case "synced":
      return shown ? "Hide lyrics" : "Show lyrics";
    case "unsynced":
      return "Show lyrics (not timed to the song)";
    case "instrumental":
      return "This song is instrumental";
    case "error":
      return "Couldn't reach the lyrics service";
    default:
      return "No lyrics found for this song";
  }
}

/**
 * Closes the whole song's lyrics, or else toggles the lyrics panel. Lyrics without
 * times have no panel: there it opens them all. Dimmed when this song has none.
 * Hidden while lyrics are off, or without a player.
 */
export function LyricsButton() {
  const enabled = useUiStore((s) => s.settings.lyrics);
  const panel = useUiStore((s) => s.settings.lyricsPanel);
  const update = useUiStore((s) => s.updateSettings);
  const full = useUiStore((s) => s.fullLyrics);
  const setFullLyrics = useUiStore((s) => s.setFullLyrics);
  const status = useLyricsStore((s) => s.status);
  const hasMedia = useMediaStore((s) => s.state.sessionId !== null);
  if (!enabled || !hasMedia) return null;

  const untimed = status === "unsynced";
  const available = full || untimed || status === "synced";
  const on = full || (panel && status === "synced");
  const title = full ? "Close the full lyrics" : lyricsButtonTitle(status, panel);
  return (
    <motion.button
      type="button"
      className="icon-button lyrics-button"
      data-on={on}
      data-unavailable={!available}
      data-loading={status === "loading"}
      aria-pressed={on}
      aria-label={available ? title : `Lyrics. ${title}`}
      title={title}
      whileTap={{ scale: 0.88 }}
      onClick={(e) => {
        e.stopPropagation();
        if (full || untimed) setFullLyrics(!full);
        else update({ lyricsPanel: !panel });
      }}
    >
      <LyricsIcon size={16} />
    </motion.button>
  );
}
