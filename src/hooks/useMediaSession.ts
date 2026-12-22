import { useEffect } from "react";
import { getMediaBackend } from "../services/mediaService";
import { appError } from "../services/windowService";
import { useMediaStore } from "../stores/mediaStore";

/** Subscribes the media store to backend events. Mount once at the root. */
export function useMediaSession(): void {
  useEffect(() => {
    let disposed = false;
    const unlisten: Array<() => void> = [];
    const { applySnapshot, applyState, addArtwork } = useMediaStore.getState();

    (async () => {
      const backend = await getMediaBackend();
      // Listen first, then fetch the snapshot, so nothing emitted in between is lost.
      const offs = await Promise.all([backend.onArtwork(addArtwork), backend.onState(applyState)]);
      if (disposed) return offs.forEach((off) => off());
      unlisten.push(...offs);
      try {
        applySnapshot(await backend.snapshot());
      } catch (e) {
        appError("media snapshot failed", e);
        useMediaStore.setState({ loaded: true });
      }
    })();

    return () => {
      disposed = true;
      unlisten.forEach((off) => off());
    };
  }, []);
}
