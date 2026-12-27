import { libraryScope, result } from "./libraryScope";
import type { KnowledgeKind } from "../types/knowledge";
import type { PracticeAnswer } from "../types/practice";

export const difficultDays = 30;
type Owned = { id: string; user_id: string; language_id: string };
type Failure = Pick<PracticeAnswer, "id" | "knowledge_item_id" | "mode" | "is_correct" | "answered_at">;
export type DifficultCount = { id: string; misses: number; fsrs: number; manual: number; lastAt: string };
export type DifficultEntry = DifficultCount & { title: string; kind: KnowledgeKind };
type Response<T> = { data: T[] | null; error: unknown; count: number | null };

// Only incorrect answers count. FSRS Again is stored as incorrect; Hard,
// Good and Easy are recalled. A manual quiz error also counts exactly once.
export function summarizeMistakes(answers: readonly Failure[]): DifficultCount[] {
  const items = new Map<string, DifficultCount>();
  const seen = new Set<string>();
  for (const answer of answers) {
    const when = Date.parse(answer.answered_at);
    if (answer.is_correct || seen.has(answer.id) || !Number.isFinite(when) ||
      (answer.mode !== "fsrs" && answer.mode !== "manual")) continue;
    seen.add(answer.id);
    const current = items.get(answer.knowledge_item_id) ?? {
      id: answer.knowledge_item_id, misses: 0, fsrs: 0, manual: 0, lastAt: answer.answered_at,
    };
    current.misses++;
    current[answer.mode]++;
    if (when > Date.parse(current.lastAt)) current.lastAt = answer.answered_at;
    items.set(current.id, current);
  }
  return [...items.values()].sort((a, b) => b.misses - a.misses ||
    Date.parse(b.lastAt) - Date.parse(a.lastAt) || a.id.localeCompare(b.id));
}

export async function loadDifficult(workspaceId: string, expectedUser: string): Promise<DifficultEntry[]> {
  const { client, userId, languageId } = await libraryScope(workspaceId);
  if (userId !== expectedUser) throw new Error("Workspace changed");
  const end = new Date(), start = new Date(end.getTime() - difficultDays * 86_400_000);
  const from = start.toISOString(), to = end.toISOString();
  async function all<T extends Owned>(read: (offset: number, size: number) => PromiseLike<Response<T>>, limit: number) {
    const rows: T[] = [], seen = new Set<string>();
    let count: number | undefined;
    do {
      const response = await read(rows.length, 200);
      const page = result(response);
      if (response.count === null || response.count < 0 || response.count > limit ||
        (count !== undefined && count !== response.count)) throw new Error("Difficult history unavailable");
      count = response.count;
      if (rows.length + page.length > count || (!page.length && rows.length < count))
        throw new Error("Difficult history changed");
      for (const row of page) {
        if (row.user_id !== userId || row.language_id !== languageId || seen.has(row.id))
          throw new Error("Difficult history scope changed");
        seen.add(row.id);
        rows.push(row);
      }
    } while (rows.length < count);
    return rows;
  }
  const answers = await all((offset, size) => client.from("practice_answers")
    .select("id,user_id,language_id,knowledge_item_id,mode,is_correct,answered_at", { count: "exact" })
    .eq("user_id", userId).eq("language_id", languageId).eq("is_correct", false)
    .gte("answered_at", from).lte("answered_at", to)
    .order("answered_at", { ascending: false }).order("id").range(offset, offset + size - 1), 10_000);
  if (answers.some(answer => answer.is_correct !== false ||
    Date.parse(answer.answered_at) < start.getTime() || Date.parse(answer.answered_at) > end.getTime() ||
    !Number.isFinite(Date.parse(answer.answered_at)))) throw new Error("Difficult history changed");
  const ranked = summarizeMistakes(answers);
  const active = new Map<string, {title: string; kind: KnowledgeKind}>();
  // Only fetch small metadata projections in bounded batches. Never display
  // removed or memorized items, or data from another workspace/account.
  for (let i = 0; i < ranked.length; i += 100) {
    const ids = ranked.slice(i, i + 100).map(entry => entry.id);
    const rows = await all((offset, size) => client.from("knowledge_items")
      .select("id,user_id,language_id,title,kind,deleted_at,memorized_at", { count: "exact" })
      .eq("user_id", userId).eq("language_id", languageId).in("id", ids)
      .is("deleted_at", null).is("memorized_at", null).order("id")
      .range(offset, offset + size - 1), ids.length);
    for (const row of rows) {
      if (!ids.includes(row.id) || row.deleted_at !== null || row.memorized_at !== null)
        throw new Error("Difficult knowledge scope changed");
      active.set(row.id, { title: row.title, kind: row.kind });
    }
  }
  return ranked.flatMap(entry => {
    const item = active.get(entry.id);
    return item ? [{ ...entry, ...item }] : [];
  });
}
