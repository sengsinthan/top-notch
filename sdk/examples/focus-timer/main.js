/// <reference path="../../top-notch.d.ts" />

const MINUTE = 60_000;
const MORE = 5 * MINUTE;

/**
 * What is running: { phase: "focus" | "break", total, end }, in ms (`end` is a time of day);
 * paused, `end` is null and `left` says how much is left. null before it starts.
 */
let run = null;
let timer;
let shown = "";
let media = null;
/** We paused the music, so we start it again. */
let musicPaused = false;

const left = () => (run.end === null ? run.left : run.end - Date.now());

/** Only sent when something changes: Top Notch counts down by itself. */
function showWidget() {
  if (!run) {
    const { focus, rest } = topNotch.settings;
    return topNotch.widget({
      title: "Focus timer",
      text: `${focus} minutes${rest ? `, then ${rest} for a break` : ""}`,
      controls: [{ id: "toggle", icon: "play", label: "Start" }],
    });
  }
  const paused = run.end === null;
  /** @type {TopNotchControl[]} */
  const controls = [
    { id: "stop", icon: "stop", label: "Stop" },
    paused ? { id: "toggle", icon: "play", label: "Go on" } : { id: "toggle", icon: "pause", label: "Pause" },
    { id: "more", text: "+5", label: "5 minutes more" },
  ];
  const title = run.phase === "focus" ? "Focus" : "Break";
  if (paused) topNotch.widget({ title, text: `${clock(run.left)} left · Paused`, progress: 1 - run.left / run.total, controls, active: true });
  else topNotch.widget({ title, countdown: { end: run.end, total: run.total }, controls, active: true });
}

function clock(ms) {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** The minutes left in the collapsed notch, sent only when they change. */
function showIcon() {
  const text = run ? `${Math.ceil(left() / MINUTE)}m` : "";
  if (text === shown) return;
  shown = text;
  topNotch.icon(run && { text, label: `${run.phase === "focus" ? "Focus" : "Break"}: ${text.slice(0, -1)} min left` });
}

function set(next) {
  run = next;
  topNotch.save(run);
  showWidget();
  tick();
}

function start(phase, minutes) {
  set({ phase, total: minutes * MINUTE, end: Date.now() + minutes * MINUTE });
}

function tick() {
  clearTimeout(timer);
  if (run && left() <= 0) return finish();
  showIcon();
  if (!run || run.end === null) return;
  // Until the minute changes; but look at the clock now and then, as a timer stands still while the PC sleeps.
  timer = setTimeout(tick, Math.min(left() % MINUTE || MINUTE, 15_000) + 10);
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
    musicPaused = true;
  }
  start("break", rest);
}

/** Only if it's still paused: the user may have started or closed the player meanwhile. */
function playOn() {
  if (musicPaused && media && !media.playing) topNotch.media("toggle");
  musicPaused = false;
}

topNotch.on("media", (now) => {
  media = now;
});

topNotch.on("settings", () => {
  if (!run) showWidget();
});

topNotch.on("control", (id) => {
  if (!run) {
    if (id === "toggle") start("focus", topNotch.settings.focus);
  } else if (id === "stop") {
    playOn();
    set(null);
  } else if (id === "more") {
    const total = run.total + MORE;
    set(run.end === null ? { ...run, total, left: run.left + MORE } : { ...run, total, end: run.end + MORE });
  } else if (id === "toggle") {
    const { phase, total } = run;
    set(run.end === null ? { phase, total, end: Date.now() + run.left } : { phase, total, end: null, left: left() });
  }
});

// Goes on after a restart of Top Notch. If it ran out meanwhile, that moment has passed.
const { saved } = topNotch;
set(saved?.total > 0 && (saved.end === null ? saved.left > 0 : saved.end > Date.now()) ? saved : null);
