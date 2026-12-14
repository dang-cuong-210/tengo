import { test, expect } from "vitest";
import { pages } from "./practiceIndex";
for (const n of [0, 1000, 10000])
  test("inventory pages " + n, async () => {
    let reads = 0;
    const rows = await pages(async (start, size) => {
      reads++;
      return {
        count: start ? null : n,
        error: null,
        data: Array.from(
          { length: Math.min(n - start, size) },
          (_, i) => i + start,
        ),
      };
    });
    expect(reads).toBe(Math.max(1, n / 1000));
    expect(rows).toEqual(Array.from({ length: n }, (_, i) => i));
  });
test("lower page cap and partial last page", async () => {
  const rows = await pages(async (start) => ({
    count: start ? null : 5,
    data: [1, 2, 3, 4, 5].slice(start, start + 2),
    error: null,
  }));
  expect(rows).toEqual([1, 2, 3, 4, 5]);
});
