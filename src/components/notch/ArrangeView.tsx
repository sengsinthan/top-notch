import { Reorder } from "framer-motion";
import type { KeyboardEvent } from "react";
import { useItems, type ItemKind, type NotchItem } from "../../features/items";
import { useUiStore } from "../../stores/uiStore";
import { AS_IS, moved, ordered, withOrder, withShown } from "../../utils/arrangement";
import { Switch } from "./controls";
import { CloseIcon, GripIcon } from "./icons";

/** Drag the buttons and icons into order, and switch off the ones not wanted. */
export function ArrangeView() {
  const setView = useUiStore((s) => s.setView);
  const update = useUiStore((s) => s.updateSettings);
  return (
    <div className="flex h-full w-full flex-col px-[18px] pb-4 pt-3.5">
      <div className="flex h-7 items-center gap-4">
        <span className="mr-auto text-[13px] font-semibold text-notch-fg">Buttons and icons</span>
        <button type="button" className="text-link" onClick={() => update({ buttons: AS_IS, icons: AS_IS })}>
          Reset
        </button>
        <button type="button" className="icon-button -mr-1.5" aria-label="Back to Settings" title="Back to Settings" onClick={() => setView("settings")}>
          <CloseIcon size={14} />
        </button>
      </div>
      <div className="mt-1.5 grid min-h-0 flex-1 grid-cols-[minmax(0,5fr)_minmax(0,6fr)] gap-3 text-[13px]">
        <ItemList kind="buttons" title="Player buttons" hint="Two fit beside the gear" />
        <ItemList kind="icons" title="Collapsed notch" hint="Each shows while in use" />
      </div>
    </div>
  );
}

function ItemList({ kind, title, hint }: { kind: ItemKind; title: string; hint: string }) {
  const items = useItems(kind);
  const arrangement = useUiStore((s) => s.settings[kind]);
  const update = useUiStore((s) => s.updateSettings);
  const order = ordered(items.map((i) => i.id), arrangement);
  const setOrder = (next: string[]) => update({ [kind]: withOrder(arrangement, next) });

  return (
    <section className="flex min-h-0 flex-col" aria-label={title}>
      <div className="px-1 text-[12px] text-notch-fg">{title}</div>
      <div className="settings-hint mb-1.5 px-1">{hint}</div>
      <Reorder.Group axis="y" values={order} onReorder={setOrder} className="settings-card arrange-list">
        {order.map((id) => (
          <ItemRow
            key={id}
            item={items.find((i) => i.id === id)!}
            shown={!arrangement.hidden.includes(id)}
            onShown={(shown) => update({ [kind]: withShown(arrangement, id, shown) })}
            onMove={(by) => setOrder(moved(order, id, by))}
          />
        ))}
      </Reorder.Group>
    </section>
  );
}

function ItemRow({ item, shown, onShown, onMove }: { item: NotchItem; shown: boolean; onShown(shown: boolean): void; onMove(by: -1 | 1): void }) {
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    e.stopPropagation();
    onMove(e.key === "ArrowUp" ? -1 : 1);
  };
  return (
    <Reorder.Item value={item.id} className="arrange-item" tabIndex={0} aria-label={`${item.name}. Arrow up and down move it`} onKeyDown={onKeyDown}>
      <GripIcon size={12} className="shrink-0 text-notch-muted opacity-60" />
      <item.Icon size={14} className="shrink-0 text-notch-muted" />
      <span className="mr-auto truncate" style={{ opacity: shown ? 1 : 0.45 }}>
        {item.name}
      </span>
      <Switch checked={shown} onChange={onShown} label={`Show ${item.name}`} />
    </Reorder.Item>
  );
}
