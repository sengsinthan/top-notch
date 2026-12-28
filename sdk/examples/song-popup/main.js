/// <reference path="../../top-notch.d.ts" />

let last = null;

topNotch.on("media", (media) => {
  // Only when the same song pauses or goes on: the notch announces new songs itself.
  const same = media && last && media.title === last.title && media.artist === last.artist;
  if (same && media.playing !== last.playing) {
    if (!media.playing) topNotch.popup("Paused");
    else if (topNotch.settings.show === "both") topNotch.popup(`Playing ${media.title}`);
  }
  last = media;
});
