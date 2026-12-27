import { expect, test } from "vitest";
import { secondsRemaining, formatRemaining } from "./examClock";

test("countdown uses absolute time, rounds up, and stays zero at expiry", () => {
  expect(secondsRemaining(undefined, 1000)).toBeUndefined();
  expect(secondsRemaining(10_000, 1000)).toBe(9);
  expect(secondsRemaining(10_000, 9999)).toBe(1);
  expect(secondsRemaining(10_000, 10_000)).toBe(0);
  expect(secondsRemaining(10_000, 60_000)).toBe(0);
  expect(formatRemaining(3600)).toBe("60:00");
  expect(formatRemaining(65)).toBe("01:05");
  expect(formatRemaining(0)).toBe("00:00");
});
