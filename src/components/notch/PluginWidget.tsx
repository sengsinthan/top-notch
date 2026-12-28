import { useEffect, useState } from "react";
import type { WidgetProps } from "../../features/types";
import { pressControl, useWidgetSeen } from "../../hooks/usePlugins";
import { EMPTY_WIDGET, type ControlIcon, type PluginControl, type PluginCountdown } from "../../plugins/messages";
import { usePluginStore } from "../../stores/pluginStore";
import { formatTime } from "../../utils/formatTime";
import { NextIcon, PauseIcon, PlayIcon, PluginIcon, PreviousIcon, StopIcon } from "./icons";
import { ControlButton } from "./PlaybackControls";
import { WidgetCard } from "./WidgetFrame";
import { WidgetRow } from "./WidgetStack";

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

/** What the plugin wants shown, in words. */
function usePluginWidget(id: string) {
  const plugin = usePluginStore((s) => s.active.find((p) => p.id === id));
  const { title, text, progress, countdown, controls } = plugin?.widget ?? EMPTY_WIDGET;
  const left = useTimeLeft(countdown);
  useWidgetSeen(id);
  return {
    path: plugin?.path ?? null,
    title: title || plugin?.name || "",
    // Rounded up: it starts at the full time, and shows 0:00 only when it's over.
    text: [countdown && `${formatTime(Math.ceil(left / 1000) * 1000)} left`, text].filter(Boolean).join(" · "),
    bar: countdown ? Math.min(1, Math.max(0, 1 - left / countdown.total)) : progress,
    controls,
  };
}

/** The one in the middle, larger than the others, like the music's play button. Two have none. */
const isMain = (controls: PluginControl[], i: number) => i === (controls.length - 1) / 2;

function Control({ plugin, control: { id, label, icon, text }, size }: { plugin: string; control: PluginControl; size: "large" | "normal" | "small" }) {
  const Icon = icon && ICONS[icon];
  return (
    <ControlButton label={label} size={size} onClick={() => pressControl(plugin, id)}>
      {Icon ? <Icon size={{ large: 30, normal: 24, small: 18 }[size]} /> : <span className="text-[13px] font-semibold tabular-nums">{text}</span>}
    </ControlButton>
  );
}

export function PluginRow({ id }: { id: string }) {
  const { path, title, text, controls } = usePluginWidget(id);
  const main = controls.find((_, i) => isMain(controls, i));
  return (
    <WidgetRow id={`plugin:${id}`} icon={<PluginIcon path={path} size={18} className="text-notch-fg/85" />} title={title} text={text}>
      {main && <Control plugin={id} control={main} size="small" />}
    </WidgetRow>
  );
}

/** A plugin's widget, open. The plugin says what to show; it is drawn here, in the same places as the music's. */
export function PluginWidget({ id, accent }: { id: string } & Pick<WidgetProps, "accent">) {
  const { path, title, text, bar, controls } = usePluginWidget(id);
  return (
    <WidgetCard
      icon={<PluginIcon path={path} size={28} />}
      title={title}
      text={text}
      bar={bar}
      accent={accent}
      controls={
        <div className="flex items-center justify-center gap-4">
          {controls.map((control, i) => (
            <Control key={control.id} plugin={id} control={control} size={isMain(controls, i) ? "large" : "normal"} />
          ))}
        </div>
      }
    />
  );
}
