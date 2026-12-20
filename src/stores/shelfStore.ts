import { create } from "zustand";
import type { ShelfItem } from "../services/shelfService";
import type { View } from "./uiStore";

interface ShelfStore {
  items: ShelfItem[];
  /** Files from another app are over the notch right now. */
  dropActive: boolean;
  /** Items are being dragged out: the notch's own drop events are ignored meanwhile. */
  draggingOut: boolean;
  /**
   * The view a file drag opened the shelf from, to go back to if nothing is dropped (and whose
   * area the shelf covers while the files are over it); null if not opened by a drag.
   */
  openedFrom: View | null;
  setItems(items: ShelfItem[]): void;
}

export const useShelfStore = create<ShelfStore>()((set) => ({
  items: [],
  dropActive: false,
  draggingOut: false,
  openedFrom: null,
  setItems: (items) => set({ items }),
}));

/**
 * Where to go when files dragged over the notch leave it without being dropped:
 * back to where the drag found it, unless the shelf has files to show.
 */
export function viewAfterDragLeave(openedFrom: View | null, items: number): View | null {
  if (openedFrom === null || items > 0) return null;
  return openedFrom === "peek" ? "compact" : openedFrom;
}
