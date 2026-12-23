import { AnimatePresence, motion } from "framer-motion";
import { usePlayback } from "../../hooks/usePlayback";
import { useMediaStore } from "../../stores/mediaStore";
import { useSyncedLines } from "../../stores/lyricsStore";
import { useShelfStore } from "../../stores/shelfStore";
import { useUiStore } from "../../stores/uiStore";
import { AlbumArtwork } from "./AlbumArtwork";
import { FullLyrics, useFullLyricsShown } from "./FullLyrics";
import { LyricsButton, LyricsPanel, useLyricsPanelShown } from "./Lyrics";
import { RepeatButton, ShuffleButton } from "./ModeButtons";
import { MicMutedBadge, PrivacyDot } from "./PrivacyIndicator";
import { SettingsButton } from "./SettingsButton";
import { ShelfButton } from "./ShelfView";
import { SleepButton } from "./SleepButton";
import { PlaybackControls } from "./PlaybackControls";
import { ProgressBar } from "./ProgressBar";
import { TrackInformation } from "./TrackInformation";
import { Waveform } from "./Waveform";

interface Props {
  artwork: string | null;
  accent: string | null;
}

export function ExpandedView({ artwork, accent }: Props) {
  const state = useMediaStore((s) => s.state);
  const send = useMediaStore((s) => s.send);
  const openPlayer = useMediaStore((s) => s.openPlayer);
  const commandError = useMediaStore((s) => s.commandError);
  const { positionMs, durationMs, hasTimeline, isPlaying } = usePlayback(true, 250);

  const lyrics = useSyncedLines();
  const showLyrics = useLyricsPanelShown();
  const fullLyrics = useFullLyricsShown();
  // Shelf, lyrics and gear all showing: at full size they'd reach under Repeat.
  const shelfButton = useShelfStore((s) => s.items.length > 0);
  const lyricsButton = useUiStore((s) => s.settings.lyrics);
  const crowded = shelfButton && lyricsButton;

  const openLabel = `Open ${state.appName ?? "the player"}`;
  const canSkip = state.controls.seek && durationMs > 0;
  const skip = (ms: number) => send({ type: "seek", positionMs: Math.min(Math.max(0, positionMs + ms), durationMs) });

  return (
    <div className="flex h-full w-full flex-col px-[18px] pb-3 pt-4">
      <div className="flex h-16 items-center gap-3.5">
        <button type="button" className="artwork-button" aria-label={openLabel} title={openLabel} onClick={openPlayer}>
          <AlbumArtwork src={artwork} size={64} radius={14} dimmed={!isPlaying} loading={state.status === "changing"} />
        </button>
        <TrackInformation track={state.track} appName={state.appName} active />
        {/* Waveform at the top (the mic/camera indicators beside it), sleep timer at the bottom of the header's right edge. */}
        <div className="flex h-16 min-w-7 shrink-0 flex-col items-end justify-between pb-0.5 pt-1.5">
          <div className="flex items-center gap-2">
            <MicMutedBadge />
            <PrivacyDot />
            <Waveform playing={isPlaying} color={accent} height={16} />
          </div>
          <SleepButton />
        </div>
      </div>

      {fullLyrics ? <FullLyrics /> : showLyrics && lyrics && <LyricsPanel lines={lyrics} />}

      {/* Fixed 16 px (its text line is 16.5) so the row below sits on whole pixels. */}
      {/* With lyrics, 2 px of this gap moves above the lyrics so they sit midway. */}
      <div className={`${fullLyrics || (showLyrics && lyrics) ? "mt-3" : "mt-3.5"} h-4`}>
        <ProgressBar
          positionMs={positionMs}
          durationMs={durationMs}
          hasTimeline={hasTimeline}
          seekable={state.controls.seek}
          accent={accent}
          onSeek={(ms) => send({ type: "seek", positionMs: ms })}
        />
      </div>

      <div className="relative mt-1.5 flex flex-1 items-center justify-center">
        <div className="absolute left-0 flex items-center">
          <SessionChip />
        </div>
        <div className="flex items-center gap-2">
          <ShuffleButton supported={state.controls.shuffle} on={state.shuffle} onCommand={send} />
          <PlaybackControls playing={isPlaying} controls={state.controls} onSkip={canSkip ? skip : undefined} onCommand={send} />
          <RepeatButton supported={state.controls.repeat} mode={state.repeat} onCommand={send} />
        </div>
        <div className={`absolute right-0 flex items-center ${crowded ? "icon-group-tight" : ""}`}>
          <ShelfButton />
          <LyricsButton />
          <SettingsButton className="" />
        </div>
      </div>

      <AnimatePresence>
        {commandError && (
          <motion.div
            className="pointer-events-none absolute inset-x-0 bottom-1 text-center text-[10px] text-notch-muted"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            role="status"
          >
            {commandError}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Shows the player's name. With several players, clicking cycles through them
 * (pinning one); after the last it returns to following Windows' current session.
 */
function SessionChip() {
  const appName = useMediaStore((s) => s.state.appName);
  const sessions = useMediaStore((s) => s.state.sessions);
  const sessionId = useMediaStore((s) => s.state.sessionId);
  const pinned = useMediaStore((s) => s.state.pinned);
  const selectSession = useMediaStore((s) => s.selectSession);
  const multiple = sessions.length > 1;

  const cycle = () => {
    const i = sessions.findIndex((s) => s.id === sessionId);
    if (!pinned) {
      // Start pinning from the session after the current one.
      selectSession(sessions[(i + 1) % sessions.length].id);
    } else if (i === sessions.length - 1) {
      selectSession(null);
    } else {
      selectSession(sessions[i + 1].id);
    }
  };

  return (
    <button
      type="button"
      className="session-chip"
      disabled={!multiple}
      aria-label={multiple ? `Playing from ${appName}. Switch player (${sessions.length} available)` : `Playing from ${appName}`}
      title={multiple ? "Switch player" : appName ?? undefined}
      onClick={(e) => {
        e.stopPropagation();
        cycle();
      }}
    >
      <span className="max-w-[52px] truncate">{appName}</span>
      {multiple && (
        <span className="flex gap-[3px]" aria-hidden="true">
          {sessions.map((s) => (
            <span key={s.id} className="session-dot" data-active={s.id === sessionId} />
          ))}
        </span>
      )}
      {pinned && <span className="sr-only">(pinned)</span>}
    </button>
  );
}
