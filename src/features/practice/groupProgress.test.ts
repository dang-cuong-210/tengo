import { test, expect } from "vitest";
import { readGroupProgress, recordGroupProgress, resetGroupProgress } from "./groupProgress";
const scope = {
  userId: "11111111-1111-4111-8111-111111111111",
  workspaceId: "22222222-2222-4222-8222-222222222222",
  groupId: "33333333-3333-4333-8333-333333333333",
};
const itemA = "44444444-4444-4444-8444-444444444444";
const itemB = "55555555-5555-4555-8555-555555555555";
test("group progress is idempotent, scoped and resettable", () => {
  resetGroupProgress(scope);
  expect(readGroupProgress(scope)).toEqual({ completed: [], saved: true });
  expect(recordGroupProgress(scope, [itemA, itemA])).toEqual({ completed: [itemA], saved: true });
  expect(recordGroupProgress(scope, [itemB])).toEqual({ completed: [itemA, itemB], saved: true });
  expect(readGroupProgress(scope)).toEqual({ completed: [itemA, itemB], saved: true });
  for (const other of [
    { ...scope, userId: itemA },
    { ...scope, workspaceId: itemB },
    { ...scope, groupId: "legacy-other" },
  ]) expect(readGroupProgress(other).completed).toEqual([]);
  expect(recordGroupProgress(scope, ["invalid"]).saved).toBe(false);
  expect(readGroupProgress(scope).completed).toEqual([itemA, itemB]);
  expect(resetGroupProgress(scope)).toEqual({ completed: [], saved: true });
  expect(readGroupProgress(scope).completed).toEqual([]);
});
