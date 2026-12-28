import { ArrangeView } from "../components/notch/ArrangeView";
import type { NotchFeature } from "./types";

/** Settings → General → Arrange: which buttons and icons show, and in what order. */
export const arrange: NotchFeature = {
  id: "arrange",
  view: { name: "arrange", Component: ArrangeView, size: { w: 420, h: 264 }, stays: true },
};
