import { AnimatePresence, motion } from "framer-motion";
import { useLyricLine } from "../../hooks/useLyrics";
import { useSleepLabel } from "../../hooks/useSleepTimer";
import { useSyncedLines } from "../../stores/lyricsStore";
import { useMediaStore } from "../../stores/mediaStore";
import { useSystemStatusStore } from "../../stores/systemStatusStore";
import { useUiStore } from "../../stores/uiStore";
import { EASE_OUT } from "./layout";
import { AlbumArtwork } from "./AlbumArtwork";
import { MoonIcon, PauseIcon, ShelfIcon, SleepIcon } from "./icons";
import { useShelfStore } from "../../stores/shelfStore";
import { MicMutedBadge, PrivacyDot } from "./PrivacyIndicator";
import { Waveform } from "./Waveform";

interface Props {
  artwork: string | null;
  accent: string | null;
}

/** Collapsed pill while something is loaded: artwork · title (or the lyric line) · waveform. */
export function CompactView({ artwork, accent }: Props) {
  const track = useMediaStore((s) => s.state.track);
  const appName = useMediaStore((s) => s.state.appName);
  const status = useMediaStore((s) => s.state.status);
  const isPlaying = status === "playing";
  const dnd = useSystemStatusStore((s) => s.dndActive);
  const sleep = useSleepLabel();
  const shelf = useShelfStore((s) => s.items.length);
  const inPill = useUiStore((s) => s.settings.lyrics && s.settings.lyricsInPill);
  const lines = useSyncedLines();
  const { index, current } = useLyricLine(inPill ? lines : null);
  // The lyric while one is being sung; the title before the first line, in breaks and when paused.
  const showLine = inPill && isPlaying && current !== "";
  const text = showLine ? current : track?.title || appName || "Media";

  return (
    <div className="flex h-full w-full items-center gap-2.5 px-[7px]">
      <AlbumArtwork src={artwork} size={22} radius={7} loading={status === "changing"} />
      <div className="relative h-4 min-w-0 flex-1 overflow-hidden">
        <AnimatePresence initial={false} mode="popLayout">
          <motion.div
            key={showLine ? `line-${index}` : "title"}
            className="absolute inset-0 truncate text-[12px] font-medium leading-4 text-notch-fg/90"
            title={text}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.3, ease: EASE_OUT }}
          >
            {text}
          </motion.div>
        </AnimatePresence>
      </div>
      {sleep && (
        <span className="flex shrink-0 items-center gap-1 text-[11px] font-medium tabular-nums text-notch-muted" aria-label={`Sleep timer: ${sleep}`}>
          <SleepIcon size={11} />
          {sleep === "End of song" ? null : sleep}
        </span>
      )}
      {shelf > 0 && (
        <ShelfIcon size={12} className="shrink-0 text-notch-muted" aria-label={`${shelf} on the shelf`} role="img" />
      )}
      {dnd && <MoonIcon size={11} className="dnd-moon -mr-1 shrink-0" aria-label="Do Not Disturb is on" role="img" />}
      <MicMutedBadge />
      <div className="flex w-[26px] justify-center pr-1.5">
        {isPlaying ? (
          <Waveform playing color={accent} height={14} bars={4} />
        ) : (
          <PauseIcon size={13} className="text-notch-muted" />
        )}
      </div>
      {/* At the very end, where the iPhone puts it. */}
      <PrivacyDot className="-ml-1.5 mr-1" />
    </div>
  );
}
