/// <reference path="../../top-notch.d.ts" />

let battery = null;

function show() {
  const { below, charging } = topNotch.settings;
  const visible = battery && battery.percent <= below && (charging || !battery.charging);
  topNotch.icon(visible ? { text: `${battery.percent}%`, label: `Battery ${battery.percent}%${battery.charging ? ", charging" : ""}` } : null);
}

topNotch.on("battery", (now) => {
  battery = now;
  show();
});
topNotch.on("settings", show);
