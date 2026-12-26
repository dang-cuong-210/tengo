import type { PracticeAnswer, PracticeSession, ReviewCard, ReviewLog } from "../types/practice";
import { historyByteLimit, historyRecordLimit, type HistoryKnowledge, type StudyHistoryRows } from "../lib/validation/studyHistoryExport";
import { libraryScope, result } from "./libraryScope";

const pageSize = 200;
type Owned = {id: string; user_id: string; language_id: string};
type Page<T> = {data: T[] | null; error: unknown; count: number | null};

export async function loadStudyHistory(
  workspaceId: string, expectedUserId: string, shouldContinue: () => boolean,
): Promise<StudyHistoryRows> {
  const check = () => {
    if (!shouldContinue()) throw new Error("Đã hủy sao lưu.");
  };
  const changed = () => new Error("Dữ liệu lịch sử đã thay đổi. Hãy dừng luyện tập và thử lại.");
  check();
  const {client, userId, languageId} = await libraryScope(workspaceId);
  if (userId !== expectedUserId) throw new Error("Phiên đăng nhập đã thay đổi.");
  let total = 0, bytes = 0;
  const encoder = new TextEncoder();
  function account<T extends Owned>(row: T, seen: Set<string>) {
    if (row.user_id !== userId || row.language_id !== languageId || seen.has(row.id)) throw changed();
    seen.add(row.id);
    total++;
    bytes += encoder.encode(JSON.stringify(row)).byteLength;
    if (total > historyRecordLimit) throw new Error("Tối đa 20.000 bản ghi mỗi lần sao lưu.");
    if (bytes > historyByteLimit) throw new Error("Dữ liệu vượt quá 20 MB. Không tạo bản sao chưa đầy đủ.");
  }

  async function read<T extends Owned>(load: (offset: number, size: number) => PromiseLike<Page<T>>) {
    const rows: T[] = [], seen = new Set<string>();
    let expected = -1;
    do {
      check();
      const response = await load(rows.length, pageSize);
      const page = result(response);
      check();
      if (response.count === null || response.count < 0) throw changed();
      if (expected < 0) {
        expected = response.count;
        if (total + expected > historyRecordLimit) throw new Error("Tối đa 20.000 bản ghi mỗi lần sao lưu.");
      }
      if (expected !== response.count || rows.length + page.length > expected ||
          (!page.length && rows.length < expected)) throw changed();
      for (const row of page) account(row, seen);
      rows.push(...page);
    } while (rows.length < expected);
    return rows;
  }

  const cards = await read<ReviewCard>((offset, size) => client.from("review_cards")
    .select("*", {count: "exact"}).eq("user_id", userId).eq("language_id", languageId)
    .order("id").range(offset, offset + size - 1));
  const logs = await read<ReviewLog>((offset, size) => client.from("review_logs")
    .select("*", {count: "exact"}).eq("user_id", userId).eq("language_id", languageId)
    .order("id").range(offset, offset + size - 1));
  const answers = await read<PracticeAnswer>((offset, size) => client.from("practice_answers")
    .select("*", {count: "exact"}).eq("user_id", userId).eq("language_id", languageId)
    .order("id").range(offset, offset + size - 1));
  const sessions = await read<PracticeSession>((offset, size) => client.from("practice_sessions")
    .select("*", {count: "exact"}).eq("user_id", userId).eq("language_id", languageId)
    .order("id").range(offset, offset + size - 1));

  const ids = [...new Set([...cards.map(card => card.knowledge_item_id), ...answers.map(answer => answer.knowledge_item_id)])].sort();
  const knowledge: HistoryKnowledge[] = [], seen = new Set<string>();
  for (let offset = 0; offset < ids.length; offset += 100) {
    const batch = ids.slice(offset, offset + 100);
    check();
    const page = result(await client.from("knowledge_items")
      .select("id,user_id,language_id,kind,title,normalized_title,updated_at,deleted_at")
      .eq("user_id", userId).eq("language_id", languageId).in("id", batch).order("id"));
    check();
    if (page.length !== batch.length || page.some(row => !batch.includes(row.id))) throw changed();
    for (const row of page) account(row, seen);
    knowledge.push(...page);
  }

  // Detect concurrent additions/deletions before offering the download.
  for (const [table, length] of [
    ["review_cards", cards.length], ["review_logs", logs.length],
    ["practice_answers", answers.length], ["practice_sessions", sessions.length],
  ] as const) {
    check();
    const response = await client.from(table).select("id", {head: true, count: "exact"})
      .eq("user_id", userId).eq("language_id", languageId);
    if (response.error) throw response.error;
    if (response.count !== length) throw changed();
  }
  check();
  const {data, error} = await client.auth.getUser();
  if (error) throw error;
  if (data.user?.id !== userId) throw new Error("Phiên đăng nhập đã thay đổi.");
  check();
  return {knowledge, cards, logs, sessions, answers};
}
