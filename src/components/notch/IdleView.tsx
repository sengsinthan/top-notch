import { useMediaStore } from "../../stores/mediaStore";
import { AlertIcon, MusicIcon } from "./icons";
import { SettingsButton } from "./SettingsButton";

interface Props {
  expanded: boolean;
}

/** Nothing playing, still loading, or media sessions unavailable. */
export function IdleView({ expanded }: Props) {
  const loaded = useMediaStore((s) => s.loaded);
  const available = useMediaStore((s) => s.state.available);
  const error = useMediaStore((s) => s.state.error);

  const Icon = available ? MusicIcon : AlertIcon;
  const title = !loaded ? "Loading…" : available ? "Nothing playing" : "Media unavailable";

  if (!expanded) {
    return (
      <div className="flex h-full w-full items-center justify-center gap-2 px-4 text-notch-muted">
        {loaded ? <Icon size={13} /> : <span className="loading-dot" />}
        <span className="text-[12px] font-medium">{title}</span>
      </div>
    );
  }

  const detail = !loaded
    ? "Looking for media sessions"
    : available
      ? "Play something in Spotify, a browser or any media app."
      : error ?? "Windows media controls could not be reached.";

  return (
    <div className="relative flex h-full w-full items-center gap-4 px-6">
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-notch-2 text-notch-muted">
        {loaded ? <Icon size={22} /> : <span className="loading-dot" />}
      </div>
      <div className="min-w-0 pr-6">
        <div className="text-[15px] font-semibold text-notch-fg">{title}</div>
        <div className="mt-0.5 text-[12px] leading-4 text-notch-muted">{detail}</div>
      </div>
      <SettingsButton className="absolute right-4 top-3.5" />
    </div>
  );
}
