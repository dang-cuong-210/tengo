import { libraryScope, result } from "./libraryScope";
import type { PracticeSession, PracticeAnswer } from "../types/practice";
import type { KnowledgeKind } from "../types/knowledge";
type Owned = { id: string; user_id: string; language_id: string };
type Response<T> = { data: T[] | null; error: unknown; count: number | null };
export type HistorySession = PracticeSession;
export type HistoryAnswer = Pick<PracticeAnswer, "id" | "knowledge_item_id" | "is_correct" | "answered_at" | "response_ms"> & { title?: string; kind?: KnowledgeKind };
export const historyLimit = 100;

async function scopedPages<T extends Owned>(
  userId: string, languageId: string, limit: number,
  read: (offset: number, size: number) => PromiseLike<Response<T>>,
) {
  const rows: T[] = [], seen = new Set<string>();
  let count: number | undefined;
  do {
    const response = await read(rows.length, Math.min(100, limit - rows.length));
    const page = result(response);
    if (response.count === null || response.count < 0 ||
      (count !== undefined && count !== response.count)) throw Error("History changed");
    count = response.count;
    if (rows.length + page.length > Math.min(count, limit) ||
      (!page.length && rows.length < Math.min(count, limit))) throw Error("History unavailable");
    for (const row of page) {
      if (row.user_id !== userId || row.language_id !== languageId || seen.has(row.id))
        throw Error("History scope changed");
      seen.add(row.id);
      rows.push(row);
    }
  } while (rows.length < Math.min(count, limit));
  return { rows, count };
}

export async function loadExamHistory(workspace: string, expectedUser: string) {
  const { client, userId, languageId } = await libraryScope(workspace);
  if (userId !== expectedUser) throw Error("Account changed");
  const data = await scopedPages(userId, languageId, historyLimit, (offset, size) =>
    client.from("practice_sessions").select("*", { count: "exact" })
      .eq("user_id", userId).eq("language_id", languageId).eq("mode", "manual")
      .not("ended_at", "is", null).order("ended_at", { ascending: false }).order("id")
      .range(offset, offset + size - 1));
  if (data.rows.some(row => row.mode !== "manual" || !row.ended_at ||
    !Number.isFinite(Date.parse(row.ended_at)) ||
    !Number.isSafeInteger(row.answer_count) || row.answer_count < 0 ||
    !Number.isSafeInteger(row.correct_count) || row.correct_count < 0 || row.correct_count > row.answer_count))
    throw Error("History unavailable");
  return data;
}
export async function loadExamAnswers(workspace: string, expectedUser: string, sessionId: string) {
  const { client, userId, languageId } = await libraryScope(workspace);
  if (userId !== expectedUser) throw Error("Account changed");
  const data = await scopedPages(userId, languageId, 500, (offset, size) =>
    client.from("practice_answers").select("id,user_id,language_id,session_id,knowledge_item_id,mode,is_correct,answered_at,response_ms", { count: "exact" })
      .eq("user_id", userId).eq("language_id", languageId).eq("session_id", sessionId).eq("mode", "manual")
      .order("answered_at").order("id").range(offset, offset + size - 1));
  if (data.count > 500 || data.rows.some(row => row.mode !== "manual" || row.session_id !== sessionId))
    throw Error("History unavailable");
  const items = new Map<string, { title: string; kind: KnowledgeKind }>();
  const ids = [...new Set(data.rows.map(row => row.knowledge_item_id))];
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    const meta = await scopedPages(userId, languageId, batch.length, (offset, size) =>
      client.from("knowledge_items").select("id,user_id,language_id,title,kind,deleted_at", { count: "exact" })
        .eq("user_id", userId).eq("language_id", languageId).is("deleted_at", null).in("id", batch)
        .order("id").range(offset, offset + size - 1));
    if (meta.count > batch.length || meta.rows.some(row => !batch.includes(row.id) || row.deleted_at !== null))
      throw Error("History scope changed");
    for (const row of meta.rows) items.set(row.id, {title: row.title, kind: row.kind});
  }
  return data.rows.map(row => ({ ...row, ...items.get(row.knowledge_item_id) })) satisfies HistoryAnswer[];
}
export function percent(correct: number, total: number): number | undefined {
  return total > 0 ? Math.round(correct / total * 100) : undefined;
}
export function wholeExamTotal(session: HistorySession, metadata: Map<string, number>) {
  const total = metadata.get(session.id);
  return total !== undefined && session.answer_count <= total ? total : undefined;
}
