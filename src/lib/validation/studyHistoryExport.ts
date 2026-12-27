import type { Goals, Language } from "../../types/domain";
import type { KnowledgeItemRow } from "../../types/knowledge";
import type { PracticeAnswer, PracticeSession, ReviewCard, ReviewLog } from "../../types/practice";

import { historyRecordLimit, historyByteLimit } from "./studyHistoryFormat.ts";
export { historyRecordLimit, historyByteLimit } from "./studyHistoryFormat.ts";
export type HistoryKnowledge = Pick<KnowledgeItemRow,
  "id" | "user_id" | "language_id" | "kind" | "title" | "normalized_title" | "updated_at" | "deleted_at">;
export type StudyHistoryRows = {
  knowledge: HistoryKnowledge[];
  cards: ReviewCard[];
  logs: ReviewLog[];
  sessions: PracticeSession[];
  answers: PracticeAnswer[];
};

function invalid(): never {
  throw new Error("Dữ liệu lịch sử không nhất quán. Hãy dừng luyện tập và thử lại.");
}
function references<T extends { id: string }>(rows: T[], prefix: string) {
  const refs = new Map(rows.map((row, index) => [row.id, prefix + (index + 1)]));
  if (refs.size !== rows.length) invalid();
  return (id: string) => refs.get(id) ?? invalid();
}

// Review snapshots are full database rows. Export only scheduling fields.
const snapshotKeys = [
  "direction", "content_revision", "revision", "stability", "stability_fast",
  "difficulty", "due_at", "last_review_at", "repetitions", "lapses", "state",
  "schedule_status", "learning_step", "scheduled_days", "suspended",
  "algorithm_version", "created_at", "updated_at",
] as const;
function snapshot(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid();
  const row = value as Record<string, unknown>;
  const fields: Record<string, string | number | boolean | null> = {};
  for (const key of snapshotKeys) {
    const field = row[key];
    if (field === null || typeof field === "string" || typeof field === "boolean" ||
        (typeof field === "number" && Number.isFinite(field))) {
      fields[key] = field;
    } else if (field !== undefined) invalid();
  }
  return fields;
}

// The scheduler configuration is server-generated JSON, not an account payload.
// Remove identifiers defensively, including in any nested future configuration.
function schedulerConfig(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(schedulerConfig);
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).filter(([key]) =>
      !/^(id|.*_id|.*Id|user|account|workspace|token|secret|authorization)$/i.test(key),
    ).map(([key, field]) => [key, schedulerConfig(field)]));
  if (value === null || typeof value === "string" || typeof value === "boolean" ||
      (typeof value === "number" && Number.isFinite(value))) return value;
  return invalid();
}

export function makeStudyHistoryJson(
  rows: StudyHistoryRows, language: Language, timezone: string, exportedAt: string,
  goals?: Goals,
) {
  const { knowledge, cards, logs, sessions, answers } = rows;
  if (knowledge.length + cards.length + logs.length + sessions.length + answers.length > historyRecordLimit)
    throw new Error("Tối đa 20.000 bản ghi mỗi lần sao lưu.");
  for (const group of [knowledge, cards, logs, sessions, answers])
    for (const row of group)
      if (row.user_id !== language.user_id || row.language_id !== language.id) invalid();
  if (goals && (goals.user_id !== language.user_id || goals.language_id !== language.id)) invalid();

  const k = references(knowledge, "k"), c = references(cards, "c");
  const s = references(sessions, "s"), a = references(answers, "a"), l = references(logs, "r");
  const cardById = new Map(cards.map(card => [card.id, card]));
  const sessionById = new Map(sessions.map(session => [session.id, session]));
  const answerById = new Map(answers.map(answer => [answer.id, answer]));
  const counts = new Map<string, {answers: number; correct: number; ms: number}>();
  for (const answer of answers) {
    const session = sessionById.get(answer.session_id);
    if (!session || session.mode !== answer.mode) invalid();
    if (answer.card_id && cardById.get(answer.card_id)?.knowledge_item_id !== answer.knowledge_item_id) invalid();
    const count = counts.get(answer.session_id) ?? {answers: 0, correct: 0, ms: 0};
    count.answers++;
    count.correct += Number(answer.is_correct);
    count.ms += answer.response_ms;
    counts.set(answer.session_id, count);
  }
  for (const session of sessions) {
    const count = counts.get(session.id) ?? {answers: 0, correct: 0, ms: 0};
    if (session.answer_count !== count.answers || session.correct_count !== count.correct ||
        session.total_response_ms !== count.ms) invalid();
  }
  const loggedAnswers = new Set<string>();
  for (const log of logs) {
    const answer = answerById.get(log.answer_id);
    if (!answer || answer.mode !== "fsrs" || answer.card_id !== log.card_id ||
        answer.session_id !== log.session_id || answer.request_id !== log.request_id ||
        loggedAnswers.has(log.answer_id)) invalid();
    loggedAnswers.add(log.answer_id);
  }
  if (answers.some(answer => answer.mode === "fsrs" && !loggedAnswers.has(answer.id))) invalid();

  const payload = {
    format: "tengo-study-history-export", version: 1, exported_at: exportedAt,
    language: {code: language.language_code, name: language.name, native_name: language.native_name},
    timezone,
    goals: goals ? {
      daily_new_items_goal: goals.daily_new_items_goal, daily_review_goal: goals.daily_review_goal,
      daily_study_minutes: goals.daily_study_minutes, desired_retention: goals.desired_retention,
    } : null,
    knowledge: knowledge.map(row => ({
      ref: k(row.id), kind: row.kind, title: row.title, normalized_title: row.normalized_title,
      updated_at: row.updated_at, deleted_at: row.deleted_at,
    })),
    cards: cards.map(row => ({
      ref: c(row.id), knowledge_ref: k(row.knowledge_item_id), ...snapshot(row),
    })),
    sessions: sessions.map(row => ({
      ref: s(row.id), mode: row.mode, started_at: row.started_at, ended_at: row.ended_at,
      answer_count: row.answer_count, correct_count: row.correct_count,
      total_response_ms: row.total_response_ms, accuracy: row.accuracy,
    })),
    answers: answers.map(row => ({
      ref: a(row.id), session_ref: s(row.session_id), knowledge_ref: k(row.knowledge_item_id),
      card_ref: row.card_id ? c(row.card_id) : null, mode: row.mode,
      is_correct: row.is_correct, response_ms: row.response_ms, answered_at: row.answered_at,
    })),
    review_logs: logs.map(row => ({
      ref: l(row.id), card_ref: c(row.card_id), answer_ref: a(row.answer_id), session_ref: s(row.session_id),
      rating: row.rating, response_ms: row.response_ms, expected_revision: row.expected_revision,
      reviewed_at: row.reviewed_at, study_date: row.study_date, timezone: row.timezone,
      was_new: row.was_new, desired_retention: row.desired_retention,
      algorithm_version: row.algorithm_version, scheduler_config: schedulerConfig(row.scheduler_config),
      before_state: snapshot(row.before_state), after_state: snapshot(row.after_state),
    })),
  };
  const text = JSON.stringify(payload, null, 2);
  const bytes = new TextEncoder().encode(text).byteLength;
  if (bytes > historyByteLimit) throw new Error("Tệp vượt quá 20 MB. Không tạo bản sao chưa đầy đủ.");
  return {text, bytes, counts: {
    knowledge: knowledge.length, cards: cards.length, logs: logs.length,
    sessions: sessions.length, answers: answers.length,
  }, filename: `tengo-${language.language_code.replace(/[^a-z0-9-]/gi, "-")}-study-history-${exportedAt.slice(0, 10)}.json`};
}
