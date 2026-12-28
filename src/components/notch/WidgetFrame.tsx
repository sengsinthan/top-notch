import { createContext, useContext, type ReactNode } from "react";
import { MicMutedBadge, PrivacyDot } from "./PrivacyIndicator";
import { SettingsButton } from "./SettingsButton";

/** The buttons beside the gear, without some. Handed in by the notch: they come from the list of features, and some of those are drawn in this frame. */
export const NotchButtons = createContext<(without?: string[]) => ReactNode>(() => null);

interface FrameProps {
  /** What the widget shows. */
  children: ReactNode;
  /** At the left of its controls. */
  left?: ReactNode;
  controls?: ReactNode;
  /** Buttons beside the gear that this widget has no use for. */
  without?: string[];
}

/** An open widget has two parts: what it shows, and below it its controls. The gear belongs to neither. */
export function WidgetFrame({ children, left, controls, without }: FrameProps) {
  const buttons = useContext(NotchButtons);
  return (
    <div className="flex h-full w-full flex-col px-[18px] pb-3 pt-4">
      {children}
      <div className="relative mt-1.5 flex flex-1 items-center justify-center">
        <div className="absolute left-0 flex items-center">{left}</div>
        <div className="flex items-center gap-2">{controls}</div>
        <div className="icon-group absolute right-0 flex items-center">
          {buttons(without)}
          <SettingsButton className="" />
        </div>
      </div>
    </div>
  );
}

interface CardProps {
  icon: ReactNode;
  title: string;
  text: string;
  /** 0–1; null for no bar. */
  bar: number | null;
  /** The bar's colour; null for the theme's. */
  accent: string | null;
  controls?: ReactNode;
}

const WITHOUT = ["lyrics"];

/** The open widget of anything but the music, in the music's layout: a tile, two lines and a bar. */
export function WidgetCard({ icon, title, text, bar, accent, controls }: CardProps) {
  return (
    <WidgetFrame controls={controls} without={WITHOUT}>
      <div className="flex h-16 items-center gap-3.5">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[14px] bg-notch-2 text-notch-fg/85">{icon}</div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold leading-5 text-notch-fg">{title}</div>
          {text && (
            <div className="mt-0.5 truncate text-[13px] leading-5 tabular-nums text-notch-muted" title={text}>
              {text}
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
          <div className="progress-track" role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(bar * 100)}>
            <div className="progress-fill" style={{ transform: `scaleX(${bar})`, background: accent ?? "var(--color-notch-accent)" }} />
          </div>
        )}
      </div>
    </WidgetFrame>
  );
}
