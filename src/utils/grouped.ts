/** Runs `f` at once, and for all the calls that follow within `ms` once more after it: many in a row cost little, and the last one counts. */
export function grouped(ms: number, f: () => void): { call(): void; stop(): void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let again = false;
  const run = () => {
    again = false;
    timer = setTimeout(() => {
      timer = undefined;
      if (again) run();
    }, ms);
    f();
  };
  return {
    call: () => (timer === undefined ? run() : void (again = true)),
    stop: () => clearTimeout(timer),
  };
}
