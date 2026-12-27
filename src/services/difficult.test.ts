import { describe, expect, it } from "vitest";
import { summarizeMistakes } from "./difficult";

type Failure = Parameters<typeof summarizeMistakes>[0][number];
const error = (id: string, item: string, day: number, mode: Failure["mode"] = "manual", is_correct = false): Failure => ({
  id, knowledge_item_id: item, mode, is_correct, answered_at: new Date(Date.UTC(2026, 11, day)).toISOString(),
});
describe("summarizeMistakes", () => {
  it("counts only unique incorrect answers, separates FSRS and quiz, sorts by misses then recency", () => {
    const first = error("a", "hard", 10, "fsrs");
    expect(summarizeMistakes([
      first, first, error("b", "hard", 12), error("c", "hard", 14, "fsrs", true),
      error("d", "earlier", 11), error("e", "later", 13), error("f", "correct", 15, "manual", true),
      { ...error("g", "invalid", 10), answered_at: "not a date" },
    ])).toEqual([
      { id: "hard", misses: 2, fsrs: 1, manual: 1, lastAt: error("b", "hard", 12).answered_at },
      { id: "later", misses: 1, fsrs: 0, manual: 1, lastAt: error("e", "later", 13).answered_at },
      { id: "earlier", misses: 1, fsrs: 0, manual: 1, lastAt: error("d", "earlier", 11).answered_at },
    ]);
  });
  it("returns an empty list without mistakes", () => {
    expect(summarizeMistakes([])).toEqual([]);
    expect(summarizeMistakes([error("a", "correct", 15, "fsrs", true)])).toEqual([]);
  });
});
