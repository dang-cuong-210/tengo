export type ReviewDirection = "forward" | "reverse";
export type PracticeMode = "fsrs" | "manual";
export type ReviewRating = 1 | 2 | 3 | 4;
export interface ReviewCard {
  id: string;
  user_id: string;
  language_id: string;
  knowledge_item_id: string;
  direction: ReviewDirection;
  content_revision: string;
  revision: number;
  stability: number;
  stability_fast: number;
  difficulty: number;
  due_at: string;
  last_review_at: string | null;
  repetitions: number;
  lapses: number;
  state: 0 | 1 | 2 | 3;
  schedule_status: "new" | "learning" | "review";
  learning_step: number;
  scheduled_days: number;
  suspended: boolean;
  algorithm_version: string;
  created_at: string;
  updated_at: string;
}
export interface PracticeSession {
  id: string;
  user_id: string;
  language_id: string;
  mode: PracticeMode;
  started_at: string;
  ended_at: string | null;
  answer_count: number;
  correct_count: number;
  total_response_ms: number;
  accuracy: number | null;
}
export interface PracticeAnswer {
  id: string;
  user_id: string;
  language_id: string;
  session_id: string;
  knowledge_item_id: string;
  card_id: string | null;
  request_id: string;
  mode: PracticeMode;
  is_correct: boolean;
  response_ms: number;
  answered_at: string;
}
export interface ReviewLog {
  id: string;
  user_id: string;
  language_id: string;
  card_id: string;
  answer_id: string;
  request_id: string;
  rating: ReviewRating;
  response_ms: number;
  session_id: string;
  expected_revision: number;
  reviewed_at: string;
  study_date: string;
  timezone: string;
  was_new: boolean;
  desired_retention: number;
  algorithm_version: string;
  scheduler_config: unknown;
  before_state: unknown;
  after_state: unknown;
}
export interface PracticeQueue {
  server_now: string;
  timezone: string;
  study_date: string;
  desired_retention: number;
  new_remaining: number;
  review_remaining: number;
  cards: ReviewCard[];
  needs_refresh: string[];
}
