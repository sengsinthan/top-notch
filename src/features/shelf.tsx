import { ShelfIcon } from "../components/notch/icons";
import { ShelfButton, ShelfView } from "../components/notch/ShelfView";
import { useShelf, useShelfCount } from "../hooks/useShelf";
import { useShelfStore } from "../stores/shelfStore";
import type { NotchFeature } from "./types";

function ShelfBadge() {
  const count = useShelfCount();
  if (count === 0) return null;
  return <ShelfIcon size={12} className="shrink-0 text-notch-muted" aria-label={`${count} on the shelf`} role="img" />;
}

/** Files dropped on the notch, kept until they are dragged out. */
export const shelf: NotchFeature = {
  id: "shelf",
  useSetup: useShelf,
  view: {
    name: "shelf",
    Component: ShelfView,
    size: { w: 420, h: 150 }, // header + one row of file tiles (scrolls sideways)
    // While files are over it, the shelf covers all of the view it replaced:
    // shrinking from under the pointer would end the drag over the notch (and the
    // shelf, still empty, would give way to that view again, and so on).
    useCovers: () => useShelfStore((s) => (s.dropActive ? s.openedFrom : null)),
  },
  button: { name: "File shelf", Icon: ShelfIcon, Component: ShelfButton },
  icon: { name: "File shelf", Icon: ShelfIcon, Component: ShelfBadge },
  row: {
    tab: "behaviour",
    setting: "shelf",
    label: "File shelf",
    hint: "Keep files dropped on the notch until you need them",
    switchLabel: "File shelf",
  },
};
