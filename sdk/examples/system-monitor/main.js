// The program (program/src/main.rs) measures, and this shows it.
topNotch.widget({ title: "CPU", text: "Measuring…" });

// Only while the notch is open: nobody sees it otherwise.
topNotch.on("visible", (visible) => topNotch.program(visible));

topNotch.on("program", ({ cpu, memory, used, total }) => {
  topNotch.widget({
    title: `CPU ${cpu}%`,
    text: `Memory ${memory}% · ${used.toFixed(1)} of ${total.toFixed(1)} GB`,
    progress: cpu / 100,
  });
});
