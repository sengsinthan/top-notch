import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { grouped } from "./grouped";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("runs the first at once, and the rest together", () => {
  const f = vi.fn();
  const g = grouped(250, f);
  g.call();
  expect(f).toHaveBeenCalledTimes(1);
  for (let i = 0; i < 100; i++) g.call();
  expect(f).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(250);
  expect(f).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(1000);
  expect(f).toHaveBeenCalledTimes(2);
  g.call();
  expect(f).toHaveBeenCalledTimes(3);
});

it("runs nothing more once stopped", () => {
  const f = vi.fn();
  const g = grouped(250, f);
  g.call();
  g.call();
  g.stop();
  vi.advanceTimersByTime(1000);
  expect(f).toHaveBeenCalledTimes(1);
});
