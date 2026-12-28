import { useEffect } from "react";
import { onArrangement } from "../services/arrangeService";
import { useUiStore } from "../stores/uiStore";
import { cleanArrangement } from "../utils/arrangement";
import type { NotchFeature } from "./types";

/** The Customise window's Arrange tab says which widgets, buttons and icons show, and in what order; the notch saves it. */
export const arrange: NotchFeature = {
  id: "arrange",
  useSetup() {
    useEffect(() => {
      const off = onArrangement(({ widgets, buttons, icons }) =>
        useUiStore.getState().updateSettings({
          ...(widgets && { widgets: cleanArrangement(widgets) }),
          ...(buttons && { buttons: cleanArrangement(buttons) }),
          ...(icons && { icons: cleanArrangement(icons) }),
        }),
      );
      return () => {
        off.then((f) => f());
      };
    }, []);
  },
};
