import { it, expect } from "vitest";
import { DefaultScheduler } from "ts-fsrs";
import { activity, aggregate, shift } from "./metrics";
import { newCard } from "../../test-fixtures/practice";
import { summarize, type StatisticsData } from "../../test-fixtures/statistics";
const now = Date.parse("2026-12-31T16:30:00Z");
const date = "2027-01-01";
const item = {
  kind: "vocabulary" as const,
  id: "a",
  updated_at: newCard.content_revision,
};
const card = {
  ...newCard,
  knowledge_item_id: item.id,
  state: 2 as const,
  stability: 4,
  stability_fast: 0.1,
  difficulty: 5,
  last_review_at: "2026-12-30T16:30:00Z",
  due_at: new Date(now).toISOString(),
};
function data(): StatisticsData {
  return {
    items: [item, { ...item, id: "b", kind: "note" }],
    cards: [card],
    tags: [],
    topics: [],
    sessions: [
      {
        id: "s",
        mode: "fsrs",
        started_at: card.last_review_at,
        ended_at: null,
      },
    ],
    answers: [0, 1, 2].map((i) => ({
      session_id: "s",
      id: String(i),
      knowledge_item_id: i ? "b" : "a",
      answered_at: new Date(now - i * 86400000).toISOString(),
      is_correct: !i,
      response_ms: 500,
    })),
  };
}
const stats = (d: StatisticsData) => summarize(d, "Asia/Tokyo", now, "");
it("uses the same dual trace forgetting curve as the pinned scheduler", async () => {
  const scheduler = await DefaultScheduler({
    version: "FSRS-7",
    desiredRetention: 0.9,
    enableFuzz: false,
  });
  expect(stats(data()).recall).toBeCloseTo(
    scheduler.model.forgettingCurve(
      { stability: 4, stabilityFast: 0.1, difficulty: 5 },
      1,
    ),
    8,
  );
});
it("counts directions separately but an item once and excludes invalid schedules", () => {
  const d = data();
  d.cards.push(
    { ...card, id: "reverse", state: 3 },
    { ...card, suspended: true },
    { ...card, content_revision: "old" },
    { ...card, state: 0 },
    { ...card, knowledge_item_id: "deleted" },
  );
  expect(stats(d)).toMatchObject({
    learned: 2,
    total: 2,
    due: 2,
    distribution: [1, 0, 0, 1],
  });
});
it("groups by local calendar with grace until the end of today", () => {
  const d = data();
  expect(stats(d)).toMatchObject({
    today: date,
    streak: 3,
    ms: 1500,
    count: 3,
    correct: 1,
  });
  d.answers.shift();
  expect(stats(d).streak).toBe(2);
  d.answers.shift();
  expect(stats(d).streak).toBe(0);
  expect(shift("2024-03-01", -1)).toBe("2024-02-29");
});
it("uses Monday weeks and crosses month and year boundaries", () => {
  const days = stats(data()).days;
  expect(activity(date, days, "day").map((b) => b.value)).toEqual([
    0, 0, 0, 0, 1, 1, 1,
  ]);
  expect(activity(date, days, "week").at(-1)).toMatchObject({
    start: "2026-12-28",
    value: 3,
  });
  expect(
    activity(date, days, "month")
      .slice(-2)
      .map((b) => b.value),
  ).toEqual([2, 1]);
});
it("counts only future due dates within the two forecast windows", () => {
  const d = data();
  for (const n of [0, 6, 7, 29, 30])
    d.cards.push({
      ...card,
      id: String(n),
      due_at: shift(date, n) + "T12:00:00+09:00",
    });
  const { forecast, due } = stats(d);
  expect(due).toBe(1);
  expect(forecast.slice(0, 7).reduce((a, b) => a + b)).toBe(2);
  expect(forecast.reduce((a, b) => a + b)).toBe(4);
});
it("filters per answer in mixed sessions and distinguishes no evidence from zero", () => {
  expect(
    summarize(data(), "UTC", now, "vocabulary", new Set(["a"])),
  ).toMatchObject({ total: 1, history: [{ count: 1, correct: 1, ms: 500 }] });
  expect(summarize(data(), "UTC", now, "note", new Set(["a"]))).toMatchObject({
    total: 0,
    count: 0,
    history: [],
    recall: null,
    streak: 0,
  });
});

it("matches row-level calculations across local midnight, grouped FSRS samples and sparse forecasts", () => {
  const expected = stats(data());
  const result = aggregate({
    account: "a",
    workspace: "ja",
    timezone: "Asia/Tokyo",
    today: date,
    total: 2,
    kinds: { note: 1, vocabulary: 1 },
    sessions: 1,
    history: [],
    learned: 3,
    due: 1,
    distribution: [1, 0, 1, 0],
    days: Object.fromEntries(expected.days),
    correct: expected.correct,
    ms: expected.ms,
    memory: [[86400, 4, 0.1, 5, 3]],
    forecast: { 6: 1, 29: 1 },
  });
  expect(result.recall).toBeCloseTo(expected.recall!, 10);
  expect(result.samples).toBe(3);
  expect(result.streak).toBe(expected.streak);
  expect(result.heatmap).toEqual(expected.heatmap);
  expect(result.forecast.slice(0, 7).reduce((a, b) => a + b)).toBe(1);
  expect(result.forecast.reduce((a, b) => a + b)).toBe(2);
});
