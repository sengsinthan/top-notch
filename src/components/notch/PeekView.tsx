import { useMediaStore } from "../../stores/mediaStore";
import { AlbumArtwork } from "./AlbumArtwork";
import { TrackInformation } from "./TrackInformation";
import { Waveform } from "./Waveform";

interface Props {
  artwork: string | null;
  accent: string | null;
}

/** Short banner shown when the track changes: artwork · title/artist · waveform. */
export function PeekView({ artwork, accent }: Props) {
  const track = useMediaStore((s) => s.state.track);
  const appName = useMediaStore((s) => s.state.appName);
  const status = useMediaStore((s) => s.state.status);

  return (
    <div className="flex h-full w-full items-center gap-3 pl-[10px] pr-5">
      <AlbumArtwork src={artwork} size={44} radius={12} loading={status === "changing"} />
      <TrackInformation track={track} appName={appName} active />
      <Waveform playing={status === "playing"} color={accent} height={16} />
    </div>
  );
}
