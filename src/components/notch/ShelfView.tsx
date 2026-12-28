import { AnimatePresence, motion } from "framer-motion";
import { useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from "react";
import {
  clearShelf,
  dragShelfItems,
  openShelfItem,
  removeShelfItem,
  revealShelfItem,
  type ShelfItem,
} from "../../services/shelfService";
import { useShelfCount } from "../../hooks/useShelf";
import { useShelfStore } from "../../stores/shelfStore";
import { useUiStore } from "../../stores/uiStore";
import { CloseIcon, FileIcon, FolderIcon, ShelfIcon } from "./icons";

/** How far (px) the pointer moves with the button held before a drag out starts. */
const DRAG_THRESHOLD = 5;

/** Starts a drag out of the notch once the pointer has moved far enough with the button held. */
function useDragOut() {
  const start = useRef<{ x: number; y: number; ids: number[] } | null>(null);
  const [dragging, setDragging] = useState<number[]>([]);

  const begin = async (ids: number[]) => {
    setDragging(ids);
    useShelfStore.setState({ draggingOut: true });
    await dragShelfItems(ids);
    useShelfStore.setState({ draggingOut: false });
    setDragging([]);
  };

  const handlers = (ids: number[]) => ({
    onPointerDown: (e: PointerEvent) => {
      start.current = e.button === 0 ? { x: e.clientX, y: e.clientY, ids } : null;
    },
    onPointerMove: (e: PointerEvent) => {
      const s = start.current;
      if (!s || (e.buttons & 1) === 0) {
        start.current = null;
        return;
      }
      if (Math.hypot(e.clientX - s.x, e.clientY - s.y) >= DRAG_THRESHOLD) {
        start.current = null;
        void begin(s.ids);
      }
    },
    onPointerUp: () => {
      start.current = null;
    },
  });

  return { handlers, dragging };
}

/** Files dropped on the notch: drag them out again, double-click to open, right-click to show in Explorer. */
export function ShelfView() {
  const items = useShelfStore((s) => s.items);
  const dropActive = useShelfStore((s) => s.dropActive);
  const setView = useUiStore((s) => s.setView);
  const { handlers, dragging } = useDragOut();
  const row = useRef<HTMLDivElement>(null);

  // A mouse wheel scrolls the row of files sideways.
  const onWheel = (e: WheelEvent) => {
    const el = row.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    el.scrollLeft += Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
  };

  return (
    <div className="relative flex h-full w-full flex-col px-[18px] pb-3 pt-3.5">
      <div className="flex h-7 items-center gap-2">
        <ShelfIcon size={15} className="text-notch-muted" />
        <span className="text-[13px] font-semibold text-notch-fg">Shelf</span>
        {items.length > 0 && (
          <span className="text-[12px] tabular-nums text-notch-muted">
            {items.length} {items.length === 1 ? "item" : "items"}
          </span>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          {items.length > 1 && (
            <button
              type="button"
              className="session-chip cursor-grab"
              title="Drag all the files somewhere"
              aria-label="Drag all files"
              {...handlers(items.map((i) => i.id))}
            >
              Drag all
            </button>
          )}
          {items.length > 0 && (
            <button
              type="button"
              className="session-chip"
              title="Take every file off the shelf (the files themselves are kept)"
              onClick={(e) => {
                e.stopPropagation();
                clearShelf();
              }}
            >
              Clear
            </button>
          )}
          <motion.button
            type="button"
            className="icon-button -mr-1.5"
            aria-label="Close the shelf"
            title="Close"
            whileTap={{ scale: 0.88 }}
            onClick={(e) => {
              e.stopPropagation();
              setView("compact");
            }}
          >
            <CloseIcon size={14} />
          </motion.button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center text-center text-notch-muted">
          <div className="text-[13px] font-medium text-notch-fg">Drop files here</div>
          <div className="mt-0.5 text-[11.5px]">They stay on the shelf until you drag them out.</div>
        </div>
      ) : (
        <div
          ref={row}
          className="shelf-row mt-2 flex min-h-0 flex-1 items-start gap-1 overflow-x-auto overflow-y-hidden"
          onWheel={onWheel}
          role="list"
          aria-label="Files on the shelf"
        >
          <AnimatePresence initial={false}>
            {items.map((item) => (
              <Tile key={item.id} item={item} dragging={dragging.includes(item.id)} handlers={handlers([item.id])} />
            ))}
          </AnimatePresence>
        </div>
      )}

      <AnimatePresence>
        {dropActive && (
          <motion.div
            className="shelf-drop pointer-events-none absolute inset-2 flex items-center justify-center"
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            <span className="flex items-center gap-2 text-[13px] font-medium text-notch-fg">
              <ShelfIcon size={16} />
              Drop to keep on the shelf
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Tile({
  item,
  dragging,
  handlers,
}: {
  item: ShelfItem;
  dragging: boolean;
  handlers: ReturnType<ReturnType<typeof useDragOut>["handlers"]>;
}) {
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      openShelfItem(item.id);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      removeShelfItem(item.id);
    }
  };
  const Fallback = item.isDir ? FolderIcon : FileIcon;

  return (
    <motion.div
      role="listitem"
      className="shelf-tile group"
      data-dragging={dragging}
      layout
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: dragging ? 0.4 : 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.15 } }}
      transition={{ type: "spring", visualDuration: 0.3, bounce: 0.2 }}
    >
      <button
        type="button"
        className="shelf-item"
        title={`${item.path}\nDrag to move or copy · Double-click to open · Right-click to show in folder`}
        aria-label={`${item.name}. Enter opens it, Delete takes it off the shelf`}
        onDoubleClick={(e) => {
          e.stopPropagation();
          openShelfItem(item.id);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          revealShelfItem(item.id);
        }}
        onKeyDown={onKeyDown}
        {...handlers}
      >
        <span className="flex h-10 w-10 items-center justify-center">
          {item.icon ? (
            <img src={item.icon} alt="" draggable={false} className="max-h-10 max-w-10 object-contain" />
          ) : (
            <Fallback size={30} className="text-notch-muted" />
          )}
        </span>
        <span className="shelf-name">{item.name}</span>
      </button>
      <button
        type="button"
        className="shelf-remove"
        aria-label={`Take ${item.name} off the shelf`}
        title="Take off the shelf"
        onClick={(e) => {
          e.stopPropagation();
          removeShelfItem(item.id);
        }}
      >
        <CloseIcon size={9} />
      </button>
    </motion.div>
  );
}

/** Opens the shelf; shown only while it holds files (dropping files on the notch opens it too). */
export function ShelfButton({ className = "" }: { className?: string }) {
  const count = useShelfCount();
  const setView = useUiStore((s) => s.setView);
  if (count === 0) return null;
  const label = `Shelf: ${count} ${count === 1 ? "file" : "files"}`;
  return (
    <motion.button
      type="button"
      className={`icon-button relative ${className}`}
      aria-label={label}
      title={label}
      whileTap={{ scale: 0.88 }}
      onClick={(e) => {
        e.stopPropagation();
        setView("shelf");
      }}
    >
      <ShelfIcon size={16} />
      <span className="shelf-count" aria-hidden="true">
        {count > 9 ? "9+" : count}
      </span>
    </motion.button>
  );
}
