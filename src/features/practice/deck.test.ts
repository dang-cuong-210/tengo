import { test, expect } from "vitest";
import { newCard } from "../../test-fixtures/practice";
import type { KnowledgeItem } from "../../types/knowledge";
import type { PracticeQueue } from "../../types/practice";
import { plan, quizPool, faces } from "./deck";
function word(title: string, meaning: string): KnowledgeItem {
  return {
    id: title + meaning,
    language_id: newCard.language_id,
    user_id: newCard.user_id,
    created_at: newCard.created_at,
    updated_at: newCard.content_revision,
    deleted_at: null,
    kind: "vocabulary",
    attributes: {},
    notes: "",
    normalized_title: title,
    search_vector: "",
    title,
    meaning,
  };
}
const items = [
  word("花", "hoa"),
  word("木", "cây"),
  word("雨", "mưa"),
  word("雪", "tuyết"),
];
const due = { ...newCard, knowledge_item_id: items[0].id, state: 2 as const };
const queue: PracticeQueue = {
  server_now: due.due_at,
  timezone: "UTC",
  study_date: "2026-12-01",
  desired_retention: 0.9,
  new_remaining: 1,
  review_remaining: 4,
  cards: [due],
  needs_refresh: [],
};
test("due cards precede unseen knowledge and respect new allowance", () => {
  const deck = plan(items, [due], queue, "forward");
  expect([deck.due, deck.fresh]).toEqual([1, 3]);
  expect(deck.ready.map((q) => q.item)).toEqual(items.slice(0, 2));
  expect(
    plan(items, [due], { ...queue, new_remaining: 0 }, "forward").ready,
  ).toHaveLength(1);
});
test("suspended, future and changed cards are not new", () => {
  const stale = { ...queue, cards: [], needs_refresh: [due.id] };
  const deck = plan(
    items.slice(0, 3),
    [
      due,
      { ...due, id: "b", knowledge_item_id: items[1].id, suspended: true },
      { ...due, id: "c", knowledge_item_id: items[2].id, due_at: "2027-01-01" },
    ],
    stale,
    "forward",
  );
  expect(deck.ready).toEqual([]);
  expect(deck.refresh).toEqual([
    { id: due.id, revision: due.content_revision },
  ]);
});
test("reverse cards are independent", () => {
  expect(plan(items, [due], queue, "reverse").fresh).toBe(4);
  expect(faces(items[0], "reverse")).toEqual(["hoa", "花"]);
});
test("quiz excludes alternative correct meanings and normalized duplicates", () => {
  const pool = quizPool(
    [...items, word("花", "bông"), word("空", " HOA ")],
    "forward",
  );
  expect(pool.build(items.slice(0, 1), 1)[0].options?.sort()).toEqual(
    items.map((i) => i.meaning).sort(),
  );
  expect(quizPool(items.slice(0, 3), "forward").available(items[0])).toBe(
    false,
  );
});
