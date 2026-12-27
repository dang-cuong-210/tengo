import { knowledgeRecord, libraryScope, result } from "./libraryScope";
import type { KnowledgeKind, KnowledgeItemRow } from "../types/knowledge";
import { libraryIdSchema, libraryListSchema } from "../lib/validation/knowledge";

export type SpeakingMode = "words" | "examples";
export const speakingPageSize = 50;
export type SpeakingFilters = { levelId?: string; topicId?: string };
export async function speakingBatch(
  workspaceId: string,
  mode: SpeakingMode,
  favorites: boolean,
  includeMemorized: boolean,
  offset: number,
  filters: SpeakingFilters = {},
) {
  libraryListSchema.parse({ offset, limit: speakingPageSize });
  const levelId = filters.levelId ? libraryIdSchema.parse(filters.levelId) : undefined;
  const topicId = filters.topicId ? libraryIdSchema.parse(filters.topicId) : undefined;
  const { client, userId, languageId } = await libraryScope(workspaceId);
  const kinds: KnowledgeKind[] = mode === "words"
    ? ["vocabulary", "phrase"]
    : ["vocabulary", "phrase", "grammar", "kanji", "hanzi"];
  // Match Library classification semantics: filter joined associations before
  // applying the page range. Both selected classifications must match.
  const embeds = ["*"];
  if (levelId) embeds.push("filter_tag_0:knowledge_tags!inner()");
  if (topicId) embeds.push("filter_collection:collection_items!inner()");
  let query = client.from("knowledge_items").select(embeds.join(","), { count: "exact" })
    .eq("user_id", userId).eq("language_id", languageId)
    .in("kind", kinds).is("deleted_at", null);
  if (levelId) query = query.eq("filter_tag_0.tag_id", levelId)
    .eq("filter_tag_0.user_id", userId).eq("filter_tag_0.language_id", languageId)
    .is("filter_tag_0.deleted_at", null);
  if (topicId) query = query.eq("filter_collection.collection_id", topicId)
    .eq("filter_collection.user_id", userId).eq("filter_collection.language_id", languageId)
    .is("filter_collection.deleted_at", null);
  if (!includeMemorized) query = query.is("memorized_at", null);
  if (favorites) query = query.not("favorite_at", "is", null);
  const response = await query.order("created_at", { ascending: false })
    .order("id").range(offset, offset + speakingPageSize - 1);
  const rows = result(response) as unknown as KnowledgeItemRow[];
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
