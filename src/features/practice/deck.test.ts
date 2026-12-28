import { test, expect } from "vitest";
import { newCard } from "../../test-fixtures/practice";
import type { KnowledgeItem } from "../../types/knowledge";
import type { PracticeQueue } from "../../types/practice";
import { plan, quizPool, faces, uniqueQuizPrompts } from "./deck";
function word(title: string, meaning: string): KnowledgeItem {
  return {
    id: title + meaning,
    language_id: newCard.language_id,
    user_id: newCard.user_id,
    created_at: newCard.created_at,
    updated_at: newCard.content_revision,
    deleted_at: null,
    memorized_at: null,
      favorite_at: null,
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
test("saved progress belongs to one account and workspace only", async () => {
  const { initial, read, write, clear } = await import("./resume");
  const language = {
    user_id: newCard.user_id,
    id: newCard.language_id,
    name: "Japanese",
    language_code: "ja",
    native_name: "日本語",
    icon: null,
    proficiency_level: null,
    sort_order: 1,
    is_archived: false,
  };
  const snap = initial({
    id: crypto.randomUUID(),
    mode: "fsrs",
    language,
    direction: "forward",
    questions: [
      {
        item: { ...items[0], id: crypto.randomUUID(), notes: "private notes" },
      },
    ],
  });
  expect(write(language, snap)).toBe(true);
  expect(read(language)).toEqual(snap);
  expect(JSON.stringify(snap)).not.toContain("private notes");
  expect(read({ ...language, user_id: crypto.randomUUID() })).toBeUndefined();
  expect(read({ ...language, id: crypto.randomUUID() })).toBeUndefined();
  clear(language, snap.id);
  expect(read(language)).toBeUndefined();
});

test("custom exam avoids duplicate prompts in either direction", () => {
  expect(uniqueQuizPrompts([word("Ａ", "first"), word("a", "second"), word("b", "third")], "forward").map(item => item.title)).toEqual(["Ａ", "b"]);
  expect(uniqueQuizPrompts([word("甲", "Same"), word("乙", " same "), word("丙", "other")], "reverse").map(item => item.title)).toEqual(["甲", "丙"]);
});

test("exam checkpoint preserves validated choices and remains backward-compatible", async () => {
  const { initial, read, write, clear } = await import("./resume");
  const language = {
    user_id: newCard.user_id, id: newCard.language_id,
    name: "Japanese", language_code: "ja", native_name: "日本語",
    icon: null, proficiency_level: null, sort_order: 1, is_archived: false,
  };
  const questions = [items[0], items[1]].map(item => ({
    item: { ...item, id: crypto.randomUUID() },
    options: items.map(row => row.meaning),
  }));
  const now = Date.now();
  const exam = initial({ id: crypto.randomUUID(), mode: "manual", exam: true, examMinutes: 5, language, direction: "forward", questions });
  expect(exam.examResponses).toEqual([]);
  expect(exam.deadlineAt).toBeGreaterThanOrEqual(now + 300_000);
  expect(exam.deadlineAt).toBeLessThanOrEqual(Date.now() + 300_000);
  const answered = { ...exam, index: 1, examResponses: [{ index: 0, choice: "hoa" }] };
  expect(write(language, answered)).toBe(true);
  expect(read(language)).toEqual(answered);
  expect(write(language, { ...answered, deadlineAt: now - 1000 })).toBe(true);
  expect(read(language)?.deadlineAt).toBe(now - 1000);
  expect(write(language, { ...answered, examResponses: [] })).toBe(true);
  expect(read(language)).toBeUndefined();
  expect(write(language, { ...answered, examResponses: [{ index: 0, choice: "not an option" }] })).toBe(true);
  expect(read(language)).toBeUndefined();
  expect(write(language, answered)).toBe(true);
  clear(language, exam.id);
  const legacy = initial({ id: crypto.randomUUID(), mode: "manual", language, direction: "forward", questions });
  expect(write(language, legacy)).toBe(true);
  expect(read(language)?.exam).toBeUndefined();
  clear(language, legacy.id);
});


test("quiz ignores selected items without valid question and answer content", () => {
  const empty = word("Blank", "   ");
  const missing = word("Not in the pool", "meaning");
  for (const direction of ["forward", "reverse"] as const) {
    const pool = quizPool([...items, empty], direction);
    expect(pool.available(empty)).toBe(false);
    expect(pool.available(missing)).toBe(false);
    expect(pool.build([empty, missing, items[0]], 3).map(question => question.item.id)).toEqual([items[0].id]);
  }
});


test("group checkpoint persists its ID and rejects it on an FSRS round", async () => {
  const { initial, read, write, clear } = await import("./resume");
  const language = {
    user_id: newCard.user_id, id: newCard.language_id, name: "Japanese",
    language_code: "ja", native_name: "日本語", icon: null,
    proficiency_level: null, sort_order: 1, is_archived: false,
  };
  const groupId = crypto.randomUUID();
  const questions = [{ item: { ...items[0], id: crypto.randomUUID() }, options: items.map(item => item.meaning) }];
  const run = { id: crypto.randomUUID(), mode: "manual" as const, direction: "forward" as const, language, groupId, questions };
  const snapshot = initial(run);
  expect(write(language, snapshot)).toBe(true);
  expect(read(language)?.groupId).toBe(groupId);
  expect(() => initial({ ...run, mode: "fsrs", questions: [{ item: questions[0].item }] })).toThrow();
  clear(language, snapshot.id);
});
