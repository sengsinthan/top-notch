/// <reference path="../../top-notch.d.ts" />

const MINUTE = 60_000;
/** A second click this soon after the first one stops the timer. */
const STOP_MS = 4000;

/** What is running: { phase: "focus" | "break", end: when, in ms }; null while nothing is. */
let run = null;
let timer;
let shown = "";
let lastClick = 0;
let media = null;
/** We paused the music, so we start it again. */
let paused = false;

const minutesLeft = () => Math.max(1, Math.ceil((run.end - Date.now()) / MINUTE));

/** Shows the time left. It only changes once a minute, so only then is anything sent. */
function show() {
  const label = run ? `${run.phase === "focus" ? "Focus" : "Break"}: ${minutesLeft()} min left` : "Start the focus timer";
  if (label === shown) return;
  shown = label;
  topNotch.button({ label, on: run !== null });
  topNotch.icon(run && { text: `${minutesLeft()}m`, label });
}

function set(next) {
  run = next;
  topNotch.save(run);
  tick();
}

function start(phase, minutes) {
  set({ phase, end: Date.now() + minutes * MINUTE });
}

function tick() {
  clearTimeout(timer);
  if (run && Date.now() >= run.end) return finish();
  show();
  if (!run) return;
  // Until the number changes; but look at the clock now and then, as a timer stands still while the PC sleeps.
  const left = run.end - Date.now();
  timer = setTimeout(tick, Math.min(left % MINUTE || MINUTE, 15_000) + 10);
}

function finish() {
  const { rest, pause } = topNotch.settings;
  if (run.phase === "break") {
    topNotch.popup({ text: "Break's over", seconds: 6 });
    playOn();
    return set(null);
  }
  topNotch.popup({ text: "Time for a break", seconds: 6 });
  if (rest === 0) return set(null);
  if (pause && media?.playing) {
    topNotch.media("toggle");
    paused = true;
  }
  start("break", rest);
}

/** Only if it's still paused: the user may have started or closed the player meanwhile. */
function playOn() {
  if (paused && media && !media.playing) topNotch.media("toggle");
  paused = false;
}

topNotch.on("media", (now) => {
  media = now;
});

topNotch.on("button", () => {
  const again = Date.now() - lastClick < STOP_MS;
  lastClick = Date.now();
  if (!run) {
    const { focus } = topNotch.settings;
    start("focus", focus);
    lastClick = 0; // the click that starts it isn't the first of two
    topNotch.popup(`Focus for ${focus} minutes`);
  } else if (again) {
    playOn();
    set(null);
    topNotch.popup("Timer stopped");
  } else {
    topNotch.popup({ text: `${minutesLeft()} min left · click again to stop`, seconds: 4 });
  }
});

// Goes on after a restart of Top Notch. If it ran out meanwhile, that moment has passed.
set(topNotch.saved?.end > Date.now() ? topNotch.saved : null);
