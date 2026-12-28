import { useRef, type ComponentType, type PointerEvent, type ReactNode } from "react";
import { LyricsIcon, MoonIcon, SleepIcon } from "../components/notch/icons";
import { LyricsButton } from "../components/notch/Lyrics";
import { useSleepLabel } from "../hooks/useSleepTimer";
import { useSystemStatusStore } from "../stores/systemStatusStore";
import { useUiStore } from "../stores/uiStore";
import { movedPast, ordered, withOrder } from "../utils/arrangement";
import { FEATURES } from ".";

/** A button of the expanded notch, or an icon of the collapsed one, that the user can move and hide. */
export interface NotchItem {
  id: string;
  name: string;
  Icon: ComponentType<{ size?: number; className?: string }>;
  /** Renders nothing while there's no use for it. */
  Component: ComponentType;
}

export type ItemKind = "buttons" | "icons";

function SleepCountdown() {
  const sleep = useSleepLabel();
  if (!sleep) return null;
  return (
    <span className="flex shrink-0 items-center gap-1 text-[11px] font-medium tabular-nums text-notch-muted" aria-label={`Sleep timer: ${sleep}`}>
      <SleepIcon size={11} />
      {sleep === "End of song" ? null : sleep}
    </span>
  );
}

function DndMoon() {
  const dnd = useSystemStatusStore((s) => s.dndActive);
  return dnd ? <MoonIcon size={11} className="dnd-moon -mr-1 shrink-0" aria-label="Do Not Disturb is on" role="img" /> : null;
}

/** All of them in their usual order, hidden ones included. */
export function useItems(kind: ItemKind): NotchItem[] {
  if (kind === "buttons") {
    return [
      ...FEATURES.flatMap(({ id, button }) => (button ? [{ id, ...button }] : [])),
      { id: "lyrics", name: "Lyrics", Icon: LyricsIcon, Component: LyricsButton },
    ];
  }
  return [
    { id: "sleep", name: "Sleep timer", Icon: SleepIcon, Component: SleepCountdown },
    ...FEATURES.flatMap(({ id, icon }) => (icon ? [{ id, ...icon }] : [])),
    { id: "dnd", name: "Do Not Disturb", Icon: MoonIcon, Component: DndMoon },
  ];
}

/** The ones to show, as the user arranged them. The buttons can be dragged into another order right there. */
export function Items({ kind }: { kind: ItemKind }) {
  const items = useItems(kind);
  const arrangement = useUiStore((s) => s.settings[kind]);
  const update = useUiStore((s) => s.updateSettings);
  const order = ordered(items.map((i) => i.id), arrangement);
  return order
    .filter((id) => !arrangement.hidden.includes(id))
    .map((id) => {
      const { Component } = items.find((i) => i.id === id)!;
      if (kind === "icons") return <Component key={id} />;
      const onPast = (other: string, to: "left" | "right") => update({ [kind]: withOrder(arrangement, movedPast(order, id, other, to)) });
      return (
        <Draggable key={id} id={id} onPast={onPast}>
          <Component />
        </Draggable>
      );
    });
}

/** Further than this (px) is a drag; less is a click with an unsteady hand. */
const DRAG_PX = 8;

/**
 * A button that trades places with its neighbour when dragged over it. With
 * pointer events: the window takes file drops, which rules out HTML drag and drop.
 */
function Draggable({ id, onPast, children }: { id: string; onPast(other: string, to: "left" | "right"): void; children: ReactNode }) {
  const from = useRef<number | null>(null);
  const dragged = useRef(false);

  const onPointerMove = (e: PointerEvent<HTMLSpanElement>) => {
    if (from.current === null) return;
    const el = e.currentTarget;
    let dx = e.clientX - from.current;
    if (!dragged.current && Math.abs(dx) < DRAG_PX) return;
    if (!dragged.current) {
      dragged.current = true;
      el.setPointerCapture(e.pointerId);
    }
    const to = dx < 0 ? "left" : "right";
    let next = to === "left" ? el.previousElementSibling : el.nextElementSibling;
    while (next instanceof HTMLElement && next.dataset.item && next.offsetWidth === 0) next = to === "left" ? next.previousElementSibling : next.nextElementSibling;
    const other = next instanceof HTMLElement ? next.dataset.item : undefined;
    if (!other) dx = 0; // nothing to trade places with on that side
    else if (Math.abs(dx) > el.offsetWidth * 0.6) {
      onPast(other, to);
      from.current += to === "left" ? -el.offsetWidth : el.offsetWidth;
      dx = e.clientX - from.current;
    }
    el.style.transform = `translateX(${dx}px)`;
  };
  const end = (e: PointerEvent<HTMLSpanElement>) => {
    from.current = null;
    e.currentTarget.style.transform = "";
  };

  return (
    <span
      className="notch-item"
      data-item={id}
      onPointerDown={(e) => {
        dragged.current = false;
        if (e.button === 0) from.current = e.clientX;
      }}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={end}
      // The click that ends a drag is meant for neither the button nor the notch.
      onClickCapture={(e) => dragged.current && e.stopPropagation()}
    >
      {children}
    </span>
  );
}
