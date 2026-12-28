import type { WidgetProps } from "../../features/types";
import { useMediaStore } from "../../stores/mediaStore";
import { MUSIC } from "../../stores/uiStore";
import { AlbumArtwork } from "./AlbumArtwork";
import { ExpandedView } from "./ExpandedView";
import { IdleView, idleTitle } from "./IdleView";
import { MusicIcon } from "./icons";
import { PlayPauseButton } from "./PlaybackControls";
import { WidgetRow } from "./WidgetStack";

/** The player, open. */
export function MusicWidget({ hasMedia, artwork, accent }: WidgetProps) {
  return hasMedia ? <ExpandedView artwork={artwork} accent={accent} /> : <IdleView expanded />;
}

export function MusicRow({ hasMedia, artwork }: WidgetProps) {
  const { track, appName, status, controls, available } = useMediaStore((s) => s.state);
  const loaded = useMediaStore((s) => s.loaded);
  const send = useMediaStore((s) => s.send);
  if (!hasMedia) return <WidgetRow id={MUSIC} icon={<MusicIcon size={18} className="text-notch-muted" />} title={idleTitle(loaded, available)} text="" />;
  return (
    <WidgetRow
      id={MUSIC}
      icon={<AlbumArtwork src={artwork} size={28} radius={8} loading={status === "changing"} />}
      title={track?.title || appName || "Unknown title"}
      text={track?.artist || ""}
    >
      <PlayPauseButton small playing={status === "playing"} controls={controls} onCommand={send} />
    </WidgetRow>
  );
}
