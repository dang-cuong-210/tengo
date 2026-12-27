import { knowledgeRecord, libraryScope, result } from "./libraryScope";
import type { KnowledgeKind } from "../types/knowledge";

export type SpeakingMode = "words" | "examples";
export const speakingPageSize = 50;
export async function speakingBatch(
  workspaceId: string,
  mode: SpeakingMode,
  favorites: boolean,
  includeMemorized: boolean,
  offset: number,
) {
  const { client, userId, languageId } = await libraryScope(workspaceId);
  const kinds: KnowledgeKind[] = mode === "words"
    ? ["vocabulary", "phrase"]
    : ["vocabulary", "phrase", "grammar", "kanji", "hanzi"];
  let query = client.from("knowledge_items").select("*", { count: "exact" })
    .eq("user_id", userId).eq("language_id", languageId)
    .in("kind", kinds).is("deleted_at", null);
  if (!includeMemorized) query = query.is("memorized_at", null);
  if (favorites) query = query.not("favorite_at", "is", null);
  const response = await query.order("created_at", { ascending: false })
    .order("id").range(offset, offset + speakingPageSize - 1);
  const rows = result(response);
  if (response.count === null || rows.some(row =>
    row.user_id !== userId || row.language_id !== languageId ||
    row.deleted_at !== null || !kinds.includes(row.kind) ||
    (!includeMemorized && row.memorized_at !== null) ||
    (favorites && !row.favorite_at))) throw new Error("Speaking queue unavailable");
  return {
    items: rows.map(knowledgeRecord),
    hasMore: rows.length > 0 && offset + rows.length < response.count,
  };
}
