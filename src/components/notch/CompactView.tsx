import { usePlayback } from "../../hooks/usePlayback";
import { useMediaStore } from "../../stores/mediaStore";
import { AlbumArtwork } from "./AlbumArtwork";
import { PauseIcon } from "./icons";
import { Waveform } from "./Waveform";

interface Props {
  artwork: string | null;
  accent: string | null;
}

/** Collapsed pill while something is loaded: artwork · title · waveform. */
export function CompactView({ artwork, accent }: Props) {
  const track = useMediaStore((s) => s.state.track);
  const appName = useMediaStore((s) => s.state.appName);
  const status = useMediaStore((s) => s.state.status);
  const { progress, hasTimeline, isPlaying } = usePlayback(true, 1000);

  return (
    <div className="relative flex h-full w-full items-center gap-2.5 px-[7px]">
      <AlbumArtwork src={artwork} size={22} radius={7} loading={status === "changing"} />
      <div className="min-w-0 flex-1 truncate text-[12px] font-medium text-notch-fg/90">
        {track?.title || appName || "Media"}
      </div>
      <div className="flex w-[26px] justify-center pr-1.5">
        {isPlaying ? (
          <Waveform playing color={accent} height={14} bars={4} />
        ) : (
          <PauseIcon size={13} className="text-notch-muted" />
        )}
      </div>
      {hasTimeline && (
        <div className="absolute inset-x-[18px] bottom-[3px] h-[2px] overflow-hidden rounded-full bg-white/10">
          <div
            className="compact-progress h-full origin-left rounded-full"
            style={{ transform: `scaleX(${progress})`, background: accent ?? "rgba(255,255,255,.7)" }}
          />
        </div>
      )}
    </div>
  );
}
