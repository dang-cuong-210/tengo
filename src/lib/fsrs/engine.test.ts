import { describe, it, expect } from "vitest";
import { scheduleReview, studyDate } from "./engine";
import { reviewRequestSchema } from "../validation/practice";
import type { ReviewRating } from "../../types/practice";
import { newCard } from "../../test-fixtures/practice";
const now = new Date("2026-12-01T00:00:00Z");
describe("pinned ts-fsrs 6.0.1 / FSRS-7 engine", () => {
  it.each([
    [1, 0.1104, "2026-12-01T00:01:00.000Z", 1],
    [2, 2.2395, "2026-12-01T14:20:20.645Z", 1],
    [3, 3.9221, "2026-12-05T18:39:55.164Z", 2],
    [4, 11.7841, "2027-01-23T20:52:05.937Z", 2],
  ] as const)(
    "fixed-clock rating %s matches upstream golden result",
    async (rating, stability, due, state) => {
      const result = await scheduleReview(newCard, rating, 0.9, now);
      expect(result.next.stability).toBe(stability);
      expect(result.next.due_at).toBe(due);
      expect(result.next.state).toBe(state);
      expect(result.next.repetitions).toBe(1);
      expect(result.next.lapses).toBe(0);
      expect(result.next.stability_fast).toBeGreaterThan(0);
      expect(result.revlog.rating).toBe(rating);
      expect(result.config.weights).toHaveLength(34);
    },
  );
  it("same input never mutates card and deterministically replays", async () => {
    const saved = structuredClone(newCard);
    expect(await scheduleReview(newCard, 3, 0.9, now)).toEqual(
      await scheduleReview(newCard, 3, 0.9, now),
    );
    expect(newCard).toEqual(saved);
  });
  it("higher retention produces a shorter next interval", async () => {
    const low = await scheduleReview(newCard, 3, 0.8, now),
      high = await scheduleReview(newCard, 3, 0.98, now);
    expect(Date.parse(high.next.due_at)).toBeLessThan(
      Date.parse(low.next.due_at),
    );
  });
  it("Again on an established Review card enters Relearning and increases lapse", async () => {
    const first = await scheduleReview(newCard, 3, 0.9, now);
    const card = { ...newCard, ...first.next, revision: 1 };
    const reviewed = await scheduleReview(
      card,
      1,
      0.9,
      new Date("2026-12-20T00:00:00Z"),
    );
    expect(reviewed.next.state).toBe(3);
    expect(reviewed.next.schedule_status).toBe("learning");
    expect(reviewed.next.lapses).toBe(1);
    expect(reviewed.next.repetitions).toBe(2);
    const again = await scheduleReview(
      { ...card, ...reviewed.next },
      3,
      0.9,
      new Date(reviewed.next.due_at),
    );
    expect(again.next.repetitions).toBe(3);
  });
  it.each([0, 5, -1, 1.5, NaN])("rejects invalid rating %s", async (rating) => {
    await expect(
      scheduleReview(newCard, rating as ReviewRating, 0.9, now),
    ).rejects.toThrow();
  });
  it.each([0.69, 1, NaN])("rejects invalid retention %s", async (retention) => {
    await expect(scheduleReview(newCard, 3, retention, now)).rejects.toThrow();
  });
  it("rejects backwards or invalid time and unrecognized algorithm version", async () => {
    await expect(
      scheduleReview(
        { ...newCard, last_review_at: "2026-12-02T00:00:00Z" },
        3,
        0.9,
        now,
      ),
    ).rejects.toThrow();
    await expect(
      scheduleReview(newCard, 3, 0.9, new Date("invalid")),
    ).rejects.toThrow();
    await expect(
      scheduleReview({ ...newCard, algorithm_version: "legacy" }, 3, 0.9, now),
    ).rejects.toThrow();
  });
  it.each([
    ["2026-12-01T15:30:00Z", "Asia/Tokyo", "2026-12-02"],
    ["2026-12-01T01:00:00Z", "America/Los_Angeles", "2026-11-30"],
    ["2026-03-08T06:59:00Z", "America/New_York", "2026-03-08"],
    ["2026-03-09T03:59:00Z", "America/New_York", "2026-03-08"],
    ["2026-11-02T04:59:00Z", "America/New_York", "2026-11-01"],
  ])("study day %s in %s is %s", (date, tz, expected) =>
    expect(studyDate(new Date(date), tz)).toBe(expected),
  );
  it("rejects invalid timezone", () =>
    expect(() => studyDate(now, "invalid/zone")).toThrow());
  it("review DTO rejects forged schedules and out-of-range durations", () => {
    const request = {
      language_id: newCard.language_id,
      card_id: newCard.id,
      session_id: newCard.knowledge_item_id,
      request_id: newCard.user_id,
      expected_revision: 0,
      rating: 3,
      response_ms: 0,
    };
    expect(reviewRequestSchema.safeParse(request).success).toBe(true);
    expect(
      reviewRequestSchema.safeParse({
        ...request,
        next: { due_at: "tomorrow" },
      }).success,
    ).toBe(false);
    expect(
      reviewRequestSchema.safeParse({ ...request, response_ms: -1 }).success,
    ).toBe(false);
    expect(
      reviewRequestSchema.safeParse({ ...request, expected_revision: 0.5 })
        .success,
    ).toBe(false);
  });
});
