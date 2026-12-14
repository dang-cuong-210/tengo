import {
  DefaultScheduler,
  type DefaultSchedulerCard,
  type Grade,
} from "ts-fsrs";
import { ratingSchema, retentionSchema } from "../validation/practice.ts";
import type { ReviewCard, ReviewRating } from "../../types/practice.ts";

import { ALGORITHM_VERSION } from "./version.ts";
export { ALGORITHM_VERSION };

export async function scheduleReview(
  card: ReviewCard,
  rating: ReviewRating,
  retention = 0.9,
  now: Date,
) {
  ratingSchema.parse(rating);
  retentionSchema.parse(retention);
  if (
    !Number.isFinite(now.getTime()) ||
    (card.last_review_at && now < new Date(card.last_review_at))
  )
    throw new Error("Thời điểm ôn tập không hợp lệ.");
  if (card.algorithm_version !== ALGORITHM_VERSION)
    throw new Error("Phiên bản thẻ cần được chuyển đổi trước khi ôn tập.");
  const scheduler = await DefaultScheduler({
    version: "FSRS-7",
    desiredRetention: retention,
    enableFuzz: false,
  });
  const input: DefaultSchedulerCard<"FSRS-7"> = {
    cardId: card.id,
    stability: card.stability,
    stabilityFast: card.stability_fast,
    difficulty: card.difficulty,
    state: card.state,
    scheduleStatus: card.schedule_status,
    dueAt: new Date(card.due_at),
    lastReviewAt: card.last_review_at ? new Date(card.last_review_at) : null,
    reps: card.repetitions,
    lapses: card.lapses,
    scheduledDays: card.scheduled_days,
    learningStep: card.learning_step,
  };
  const { card: next, revlog } = scheduler.review({
    card: input,
    grade: rating as Grade,
    now,
  });
  return {
    next: {
      stability: next.stability,
      stability_fast: next.stabilityFast,
      difficulty: next.difficulty,
      due_at: next.dueAt.toISOString(),
      last_review_at: next.lastReviewAt!.toISOString(),
      repetitions: next.reps,
      lapses: next.lapses,
      state: next.state,
      schedule_status: next.scheduleStatus,
      scheduled_days: next.scheduledDays,
      learning_step: next.learningStep ?? 0,
    },
    revlog,
    config: scheduler.config,
    algorithm_version: ALGORITHM_VERSION,
  };
}

export function studyDate(now: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const value = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${value("year")}-${value("month")}-${value("day")}`;
}
