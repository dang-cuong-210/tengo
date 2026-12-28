import { expect, test } from "vitest";
import { reviewableWrongIds, type HistoryAnswer } from "./examHistory";

test("retry only includes distinct failed, reviewable knowledge ids", () => {
  const answer = (id: string, item: string, is_correct: boolean, reviewable?: boolean): HistoryAnswer => ({
    id, knowledge_item_id: item, is_correct, reviewable, answered_at: "2026-12-27T00:00:00Z", response_ms: 100,
  });
  expect([...reviewableWrongIds([
    answer("1", "a", false, true), answer("2", "a", false, true),
    answer("3", "b", true, true), answer("4", "c", false, false), answer("5", "d", false),
    answer("6", "e", true, true), answer("7", "e", false, true),
  ])]).toEqual(["a", "e"]);
});
