import { Reorder } from "framer-motion";
import { useEffect, type KeyboardEvent } from "react";
import { useItems, type NotchItem } from "../../features/items";
import { useWidgets } from "../../features/widgets";
import { useArrangements } from "../../hooks/useSavedSettings";
import type { PluginInfo } from "../../plugins/types";
import { appError, getSystemStatus } from "../../services/windowService";
import { activePlugin, usePluginStore } from "../../stores/pluginStore";
import { useSystemStatusStore } from "../../stores/systemStatusStore";
import { MUSIC } from "../../stores/uiStore";
import { AS_IS, moved, ordered, withOrder, withShown, type Arrangement } from "../../utils/arrangement";
import { Switch } from "../notch/controls";
import { GripIcon } from "../notch/icons";

type Item = Pick<NotchItem, "id" | "name" | "Icon">;

/** What there is to arrange. The lists come from the notch's stores; in this window, nothing else fills them. */
function useThingsToArrange(plugins: PluginInfo[]) {
  useEffect(() => {
    usePluginStore.setState({ active: plugins.flatMap((p) => (p.enabled && !p.problem && p.manifest ? [activePlugin(p.id, p.manifest)] : [])) });
  }, [plugins]);
  useEffect(() => {
    getSystemStatus().then(
      (s) => useSystemStatusStore.setState({ level: s.battery }),
      (e) => appError("system_status failed", e),
    );
  }, []);
  return { widgets: useWidgets(), buttons: useItems("buttons"), icons: useItems("icons") };
}

/** Drag the notch's widgets, buttons and icons into order, and switch off the ones not wanted. */
export function Arrange({ plugins }: { plugins: PluginInfo[] }) {
  const { widgets, buttons, icons } = useThingsToArrange(plugins);
  const [shown, change] = useArrangements();
  return (
    <>
      <div className="flex items-baseline gap-4">
        <p className="plugin-dim mr-auto">Drag to reorder. The notch changes right away.</p>
        <button type="button" className="text-link text-[12px]" onClick={() => change({ widgets: AS_IS, buttons: AS_IS, icons: AS_IS })}>
          Reset
        </button>
      </div>
      <div className="grid grid-cols-2 items-start gap-4">
        <div className="flex min-w-0 flex-col gap-4">
          <ItemList items={widgets} value={shown.widgets} onChange={(widgets) => change({ widgets })} title="Open notch" hint="Click one there to open it" />
          <ItemList items={buttons} value={shown.buttons} onChange={(buttons) => change({ buttons })} title="Buttons" hint="Two fit beside the gear" />
        </div>
        <ItemList items={icons} value={shown.icons} onChange={(icons) => change({ icons })} title="Collapsed notch" hint="Each shows while in use" />
      </div>
    </>
  );
}

function ItemList({ items, value, onChange, title, hint }: { items: Item[]; value: Arrangement; onChange(a: Arrangement): void; title: string; hint: string }) {
  const order = ordered(items.map((i) => i.id), value);
  const setOrder = (next: string[]) => onChange(withOrder(value, next));

  return (
    <section className="min-w-0" aria-label={title}>
      <div className="px-1 text-notch-fg">{title}</div>
      <div className="settings-hint mb-1.5 px-1">{hint}</div>
      <Reorder.Group axis="y" values={order} onReorder={setOrder} className="settings-card arrange-list">
        {order.map((id) => (
          <ItemRow
            key={id}
            item={items.find((i) => i.id === id)!}
            shown={id === MUSIC || !value.hidden.includes(id)}
            always={id === MUSIC}
            onShown={(on) => onChange(withShown(value, id, on))}
            onMove={(by) => setOrder(moved(order, id, by))}
          />
        ))}
      </Reorder.Group>
    </section>
  );
}

function ItemRow({ item, shown, always, onShown, onMove }: { item: Item; shown: boolean; /** It can't be switched off. */ always: boolean; onShown(shown: boolean): void; onMove(by: -1 | 1): void }) {
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    onMove(e.key === "ArrowUp" ? -1 : 1);
  };
  return (
    <Reorder.Item value={item.id} className="arrange-item" tabIndex={0} aria-label={`${item.name}. Arrow up and down move it`} onKeyDown={onKeyDown}>
      <GripIcon size={12} className="shrink-0 text-notch-muted opacity-60" />
      <item.Icon size={14} className="shrink-0 text-notch-muted" />
      <span className="mr-auto truncate" style={{ opacity: shown ? 1 : 0.45 }}>
        {item.name}
      </span>
      {!always && <Switch checked={shown} onChange={onShown} label={`Show ${item.name}`} />}
    </Reorder.Item>
  );
}
