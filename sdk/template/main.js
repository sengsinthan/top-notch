/// <reference path="../top-notch.d.ts" />

let count = topNotch.saved?.count ?? 0;

topNotch.button({ label: "Count" });

topNotch.on("button", () => {
  count += topNotch.settings.step;
  topNotch.save({ count });
  topNotch.popup(`Clicked: ${count}`);
});
