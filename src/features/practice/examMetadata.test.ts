import { expect, test } from "vitest";
import { examMetadata, recordExam } from "./examMetadata";
import { percent, wholeExamTotal, type HistorySession } from "../../services/examHistory";
import type { Language } from "../../types/domain";

test("exam metadata remains scoped, immutable and uses server score", () => {
  const language: Language = {
    id: crypto.randomUUID(), user_id: crypto.randomUUID(), language_code: "ja", name: "Japanese", native_name: "日本語",
    icon: null, proficiency_level: null, sort_order: 1, is_archived: false,
  };
  const id = crypto.randomUUID();
  recordExam(language, id, 10);
  recordExam(language, id, 20);
  recordExam(language, crypto.randomUUID(), 100);
  expect([...examMetadata(language)]).toEqual([[id, 10]]);
  expect(examMetadata({ ...language, id: crypto.randomUUID() }).size).toBe(0);
  expect(examMetadata({ ...language, user_id: crypto.randomUUID() }).size).toBe(0);
  const row: HistorySession = {
    id, user_id: language.user_id, language_id: language.id, mode: "manual",
    started_at: "2026-12-01T00:00:00Z", ended_at: "2026-12-01T00:05:00Z",
    answer_count: 4, correct_count: 3, total_response_ms: 4000, accuracy: .75,
  };
  expect(wholeExamTotal(row, examMetadata(language))).toBe(10);
  expect(percent(row.correct_count, 10)).toBe(30);
  expect(percent(row.correct_count, row.answer_count)).toBe(75);
  expect(percent(0, 0)).toBeUndefined();
  expect(wholeExamTotal({ ...row, answer_count: 11 }, examMetadata(language))).toBeUndefined();
  localStorage.removeItem("tengo.exam.history.v1:" + language.user_id + ":" + language.id);
});
