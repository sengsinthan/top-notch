import type { ReactNode } from "react";
import { Items } from "../../features/items";
import { SettingsButton } from "./SettingsButton";

interface Props {
  /** What the widget shows. */
  children: ReactNode;
  /** At the left of its controls. */
  left: ReactNode;
  controls: ReactNode;
  /** Buttons beside the gear that this widget has no use for. */
  without?: string[];
}

/** The open notch, the same for every widget (the music's and the plugins'): the widget, below it its controls, and the gear. */
export function WidgetFrame({ children, left, controls, without }: Props) {
  return (
    <div className="flex h-full w-full flex-col px-[18px] pb-3 pt-4">
      {children}
      <div className="relative mt-1.5 flex flex-1 items-center justify-center">
        <div className="absolute left-0 flex items-center">{left}</div>
        <div className="flex items-center gap-2">{controls}</div>
        <div className="icon-group absolute right-0 flex items-center">
          <Items kind="buttons" without={without} />
          <SettingsButton className="" />
        </div>
      </div>
    </div>
  );
}
