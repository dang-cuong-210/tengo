import { z } from "zod";
import { knowledgeKindSchema } from "./knowledge.ts";
import { historyByteLimit, historyRecordLimit } from "./studyHistoryFormat.ts";
import { ALGORITHM_VERSION } from "../fsrs/version.ts";

const reference = (prefix: string) => z.string().regex(new RegExp("^" + prefix + "[1-9][0-9]{0,4}$"));
const text = (max: number) => z.string().min(1).max(max);
const timestamp = z.iso.datetime({offset: true});
const mode = z.enum(["fsrs", "manual"]);
const int = (max = 2147483647) => z.number().int().min(0).max(max);
const retention = z.number().min(.7).max(.99);
const revision = int();
const snapshotShape = {
  direction: z.enum(["forward", "reverse"]), content_revision: timestamp, revision,
  stability: z.number().min(0).max(3650000), stability_fast: z.number().min(0).max(3650000),
  difficulty: z.number().min(0).max(10), due_at: timestamp, last_review_at: timestamp.nullable(),
  repetitions: int(), lapses: int(), state: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  schedule_status: z.enum(["new","learning","review"]), learning_step: int(100),
  scheduled_days: z.number().min(0).max(36500), suspended: z.boolean(),
  algorithm_version: text(200), created_at: timestamp, updated_at: timestamp,
};
type Schedule = z.infer<z.ZodObject<typeof snapshotShape>>;
function validSchedule(row: Schedule) {
  if (row.lapses > row.repetitions || (row.last_review_at && Date.parse(row.due_at) <= Date.parse(row.last_review_at)))
    return false;
  if (row.state === 0) return row.schedule_status === "new" && row.repetitions === 0 &&
    row.last_review_at === null && row.stability === 0 && row.stability_fast === 0 && row.difficulty === 0;
  return row.schedule_status === (row.state === 2 ? "review" : "learning") &&
    row.repetitions > 0 && !!row.last_review_at && row.stability > 0 && row.stability_fast > 0 && row.difficulty >= 1;
}
const snapshot = z.strictObject(snapshotShape).refine(validSchedule);
const knowledge = z.strictObject({
  ref: reference("k"), kind: knowledgeKindSchema, title: text(300), normalized_title: text(2000),
  updated_at: timestamp, deleted_at: timestamp.nullable(),
});
const card = z.strictObject({ref: reference("c"), knowledge_ref: reference("k"), ...snapshotShape}).refine(validSchedule);
const session = z.strictObject({
  ref: reference("s"), mode, started_at: timestamp, ended_at: timestamp.nullable(),
  answer_count: int(), correct_count: int(), total_response_ms: int(Number.MAX_SAFE_INTEGER),
  accuracy: z.number().min(0).max(1).nullable(),
});
const answer = z.strictObject({
  ref: reference("a"), session_ref: reference("s"), knowledge_ref: reference("k"), card_ref: reference("c").nullable(),
  mode, is_correct: z.boolean(), response_ms: int(3600000), answered_at: timestamp,
});
const log = z.strictObject({
  ref: reference("r"), card_ref: reference("c"), answer_ref: reference("a"), session_ref: reference("s"),
  rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  response_ms: int(3600000), expected_revision: revision, reviewed_at: timestamp, study_date: z.iso.date(),
  timezone: text(200), was_new: z.boolean(), desired_retention: retention,
  algorithm_version: text(200), scheduler_config: z.record(z.string(), z.unknown()),
  before_state: snapshot, after_state: snapshot,
});
const documentSchema = z.strictObject({
  format: z.literal("tengo-study-history-export"), version: z.literal(1),
  exported_at: timestamp, language: z.strictObject({code:text(100), name:text(300), native_name:text(300)}),
  timezone: text(200),
  goals: z.strictObject({
    daily_new_items_goal: int(), daily_review_goal: int(), daily_study_minutes: int(), desired_retention: retention,
  }).nullable(),
  knowledge: z.array(knowledge).max(historyRecordLimit), cards: z.array(card).max(historyRecordLimit),
  sessions: z.array(session).max(historyRecordLimit), answers: z.array(answer).max(historyRecordLimit),
  review_logs: z.array(log).max(historyRecordLimit),
});
export type StudyHistoryDocument = z.infer<typeof documentSchema>;
export type HistoryKnowledgeRef = z.infer<typeof knowledge>;
export function historyKnowledgeKey(row: Pick<HistoryKnowledgeRef,"kind"|"normalized_title">) {
  return JSON.stringify([row.kind, row.normalized_title]);
}
function inconsistent(): never {
  throw new Error("Dữ liệu trong tệp không nhất quán. Không thể chuẩn bị khôi phục.");
}
function index<T extends {ref:string}>(rows: T[]) {
  const result = new Map(rows.map(row => [row.ref, row]));
  if (result.size !== rows.length) inconsistent();
  return result;
}
function unique<T>(values: T[]) {
  if (new Set(values).size !== values.length) inconsistent();
}

export function parseStudyHistoryRestore(source: string, languageCode: string): StudyHistoryDocument {
  if (new TextEncoder().encode(source).byteLength > historyByteLimit)
    throw new Error("Tệp quá lớn (tối đa 20 MB).");
  let raw: unknown;
  try { raw = JSON.parse(source); } catch { throw new Error("Tệp JSON không hợp lệ."); }
  if (!raw || typeof raw !== "object" || !("format" in raw) ||
      raw.format !== "tengo-study-history-export")
    throw new Error("Đây không phải tệp lịch sử học Tengo.");
  if (!("version" in raw) || raw.version !== 1)
    throw new Error("Phiên bản sao lưu chưa được hỗ trợ.");
  const parsed = documentSchema.safeParse(raw);
  if (!parsed.success) throw new Error("Cấu trúc hoặc thông số FSRS trong tệp không hợp lệ.");
  const doc = parsed.data;
  if (doc.language.code.toLowerCase() !== languageCode.toLowerCase())
    throw new Error("Tệp thuộc ngôn ngữ khác. Hãy chuyển sang đúng không gian học.");
  if (doc.knowledge.length + doc.cards.length + doc.sessions.length + doc.answers.length + doc.review_logs.length > historyRecordLimit)
    throw new Error("Tệp vượt giới hạn 20.000 bản ghi.");
  const items = index(doc.knowledge), cards = index(doc.cards), sessions = index(doc.sessions);
  const answers = index(doc.answers);
  index(doc.review_logs);
  unique(doc.knowledge.filter(row => !row.deleted_at).map(historyKnowledgeKey));
  unique(doc.cards.map(row => JSON.stringify([row.knowledge_ref,row.direction])));
  unique(doc.review_logs.map(row => JSON.stringify([row.card_ref,row.expected_revision])));
  unique(doc.review_logs.map(row => row.answer_ref));
  const referencedKnowledge = new Set([...doc.cards.map(row=>row.knowledge_ref), ...doc.answers.map(row=>row.knowledge_ref)]);
  if (referencedKnowledge.size !== items.size) inconsistent();
  for (const row of doc.cards) if (!items.has(row.knowledge_ref)) inconsistent();
  const totals = new Map<string,{n:number;correct:number;ms:number}>();
  for (const row of doc.answers) {
    const parent = sessions.get(row.session_ref);
    if (!parent || parent.mode !== row.mode || !items.has(row.knowledge_ref)) inconsistent();
    if (row.mode === "fsrs") {
      if (!row.card_ref || cards.get(row.card_ref)?.knowledge_ref !== row.knowledge_ref) inconsistent();
    } else if (row.card_ref !== null) inconsistent();
    const total = totals.get(row.session_ref) ?? {n:0,correct:0,ms:0};
    total.n++;
    total.correct += Number(row.is_correct);
    total.ms += row.response_ms;
    totals.set(row.session_ref,total);
  }
  for (const row of doc.sessions) {
    const actual = totals.get(row.ref) ?? {n:0,correct:0,ms:0};
    if (row.answer_count !== actual.n || row.correct_count !== actual.correct || row.total_response_ms !== actual.ms ||
        (actual.n === 0 ? row.accuracy !== null : row.accuracy === null || Math.abs(row.accuracy-actual.correct/actual.n)>1e-10) ||
        (row.ended_at && Date.parse(row.ended_at)<Date.parse(row.started_at))) inconsistent();
  }
  const logged = new Set<string>();
  for (const row of doc.review_logs) {
    const a = answers.get(row.answer_ref), c = cards.get(row.card_ref);
    if (!a || !c || a.mode !== "fsrs" || a.card_ref !== row.card_ref || a.session_ref !== row.session_ref ||
        a.response_ms !== row.response_ms || a.is_correct !== (row.rating >= 2) ||
        Date.parse(a.answered_at) !== Date.parse(row.reviewed_at) ||
        row.before_state.revision !== row.expected_revision || row.after_state.revision !== row.expected_revision+1 ||
        row.after_state.revision > c.revision || row.was_new !== (row.before_state.state === 0) ||
        row.before_state.direction !== c.direction || row.after_state.direction !== c.direction) inconsistent();
    logged.add(a.ref);
  }
  if (doc.answers.some(row => row.mode === "fsrs" && !logged.has(row.ref))) inconsistent();
  return doc;
}

export function incompatibleAlgorithms(doc: StudyHistoryDocument) {
  return [...new Set([
    ...doc.cards.map(row => row.algorithm_version),
    ...doc.review_logs.flatMap(row => [row.algorithm_version,row.before_state.algorithm_version,row.after_state.algorithm_version]),
  ])].filter(version => version !== ALGORITHM_VERSION);
}
