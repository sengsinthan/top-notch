import { useEffect, useState } from "react";
import { pressControl } from "../../hooks/usePlugins";
import { EMPTY_WIDGET, type ControlIcon, type PluginCountdown } from "../../plugins/messages";
import type { ActivePlugin } from "../../stores/pluginStore";
import { useUiStore } from "../../stores/uiStore";
import { formatTime } from "../../utils/formatTime";
import { MusicIcon, NextIcon, PauseIcon, PlayIcon, PluginIcon, PreviousIcon, StopIcon } from "./icons";
import { ControlButton } from "./PlaybackControls";
import { MicMutedBadge, PrivacyDot } from "./PrivacyIndicator";
import { WidgetFrame } from "./WidgetFrame";

const ICONS = { play: PlayIcon, pause: PauseIcon, stop: StopIcon, next: NextIcon, previous: PreviousIcon } satisfies Record<ControlIcon, unknown>;

/** Counted here, and only while it can be seen: the plugin says once when it ends. */
function useTimeLeft(countdown: PluginCountdown | null): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!countdown) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [countdown]);
  return countdown ? Math.max(0, countdown.end - now) : 0;
}

/** A plugin's widget. The plugin says what to show; it is drawn here, in the same places as the music's. */
export function PluginWidget({ plugin, accent }: { plugin: ActivePlugin; accent: string | null }) {
  const setWidget = useUiStore((s) => s.setWidget);
  const { title, text, progress, countdown, controls } = plugin.widget ?? EMPTY_WIDGET;
  const left = useTimeLeft(countdown);
  const bar = countdown ? Math.min(1, Math.max(0, 1 - left / countdown.total)) : progress;
  // Rounded up: it starts at the full time, and shows 0:00 only when it's over.
  const line = [countdown && `${formatTime(Math.ceil(left / 1000) * 1000)} left`, text].filter(Boolean).join(" · ");

  return (
    <WidgetFrame
      left={
        <button
          type="button"
          className="session-chip"
          aria-label="Back to the music"
          title="Back to the music"
          onClick={(e) => {
            e.stopPropagation();
            setWidget(null);
          }}
        >
          <MusicIcon size={12} />
          Music
        </button>
      }
      controls={
        <div className="flex items-center justify-center gap-4">
          {controls.map(({ id, label, icon, text: short }, i) => {
            // The one in the middle is the main one, like the music's play button.
            const large = controls.length % 2 === 1 && i === (controls.length - 1) / 2;
            const Icon = icon && ICONS[icon];
            return (
              <ControlButton key={id} label={label} large={large} onClick={() => pressControl(plugin.id, id)}>
                {Icon ? <Icon size={large ? 30 : 24} /> : <span className="text-[13px] font-semibold tabular-nums">{short}</span>}
              </ControlButton>
            );
          })}
        </div>
      }
      without={["lyrics", `plugin:${plugin.id}`]}
    >
      <div className="flex h-16 items-center gap-3.5">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[14px] bg-notch-2 text-notch-fg/85">
          <PluginIcon path={plugin.path} size={28} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold leading-5 text-notch-fg">{title || plugin.name}</div>
          {line && (
            <div className="mt-0.5 truncate text-[13px] leading-5 tabular-nums text-notch-muted" title={text || undefined}>
              {line}
            </div>
          )}
        </div>
        <div className="flex h-16 shrink-0 items-start gap-2 pt-1.5">
          <MicMutedBadge />
          <PrivacyDot />
        </div>
      </div>
      <div className="mt-3.5 flex h-4 items-center">
        {bar !== null && (
          <div className="progress-track" role="progressbar" aria-label={title || plugin.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(bar * 100)}>
            <div className="progress-fill" style={{ transform: `scaleX(${bar})`, background: accent ?? "var(--color-notch-accent)" }} />
          </div>
        )}
      </div>
    </WidgetFrame>
  );
}
