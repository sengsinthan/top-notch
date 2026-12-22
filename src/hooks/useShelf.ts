import { useEffect } from "react";
import { getShelfItems, onFileDrag, onShelfItems } from "../services/shelfService";
import { appError } from "../services/windowService";
import { useShelfStore, viewAfterDragLeave } from "../stores/shelfStore";
import { useUiStore } from "../stores/uiStore";

/**
 * Keeps the shelf's items in sync with Rust, and opens the shelf when files are
 * dragged onto the notch (from any view): it shows where to drop them, and goes
 * back if they leave without being dropped.
 */
export function useShelf() {
  useEffect(() => {
    const store = useShelfStore;
    const offItems = onShelfItems((items) => store.getState().setItems(items));
    // Read once listening: Rust loads the saved shelf in the background at startup,
    // and its update must not fall between the read and the listener.
    offItems
      .then(() => getShelfItems())
      .then((items) => store.getState().setItems(items))
      .catch((e) => appError("shelf_items failed", e));
    const offDrag = onFileDrag((e) => {
      const shelf = store.getState();
      if (shelf.draggingOut) return;
      const ui = useUiStore.getState();
      if (e.type === "enter") {
        store.setState({ dropActive: true, openedFrom: ui.view === "shelf" ? shelf.openedFrom : ui.view });
        if (ui.view !== "shelf") ui.setView("shelf");
      } else if (e.type === "drop") {
        store.setState({ dropActive: false, openedFrom: null });
      } else {
        const back = viewAfterDragLeave(shelf.openedFrom, shelf.items.length);
        store.setState({ dropActive: false, openedFrom: null });
        if (back && ui.view === "shelf") ui.setView(back);
      }
    });
    return () => {
      offItems.then((f) => f());
      offDrag.then((f) => f());
    };
  }, []);
}
