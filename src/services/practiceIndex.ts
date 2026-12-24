import { libraryScope, result, knowledgeRecord } from "./libraryScope";
import { libraryIdSchema } from "../lib/validation/knowledge";
import type { KnowledgeItem } from "../types/knowledge";
export type IndexRow = Pick<KnowledgeItem, "id" | "kind" | "updated_at" | "favorite_at">;

// Use the returned page length, including projects with a lower PostgREST cap.
export async function pages<T>(
  read: (
    start: number,
    size: number,
  ) => PromiseLike<{ data: T[] | null; error: unknown; count: number | null }>,
) {
  const first = await read(0, 1000);
  const rows = result(first);
  const size = rows.length;
  if (first.count === null || (!size && first.count))
    throw new Error("Missing inventory count");
  for (let start = size; start < first.count; start += size * 3) {
    const batch = await Promise.all(
      [start, start + size, start + 2 * size]
        .filter((i) => i < first.count!)
        .map((i) => read(i, size)),
    );
    for (const response of batch) rows.push(...result(response));
  }
  return rows;
}
export async function inventory(workspace: string) {
  const { client, userId, languageId } = await libraryScope(workspace);
  const [items, cards] = await Promise.all([
    pages((start, size) =>
      client
        .from("knowledge_items")
        .select("id,kind,updated_at,favorite_at", start ? {} : { count: "exact" })
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .is("memorized_at", null)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .order("id")
        .range(start, start + size - 1),
    ),
    pages((start, size) =>
      client
        .from("review_cards")
        .select(
          "id,knowledge_item_id,direction,state,suspended,due_at",
          start ? {} : { count: "exact" },
        )
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .order("id")
        .range(start, start + size - 1),
    ),
  ]);
  return {
    items: [...new Map(items.map((i) => [i.id, i as IndexRow])).values()],
    cards,
  };
}
export async function filteredIds(
  workspace: string,
  topic: string,
  level: string,
) {
  const { client, userId, languageId } = await libraryScope(workspace);
  const columns = ["id"];
  if (topic) columns.push("filter_collection:collection_items!inner()");
  if (level) columns.push("filter_tag_0:knowledge_tags!inner()");
  const rows = await pages((start, size) => {
    let query = client
      .from("knowledge_items")
      .select(columns.join(","), start ? {} : { count: "exact" })
      .eq("user_id", userId)
      .eq("language_id", languageId)
      .is("memorized_at", null)
      .is("deleted_at", null);
    if (topic)
      query = query
        .eq("filter_collection.collection_id", libraryIdSchema.parse(topic))
        .is("filter_collection.deleted_at", null);
    if (level)
      query = query
        .eq("filter_tag_0.tag_id", libraryIdSchema.parse(level))
        .is("filter_tag_0.deleted_at", null);
    return query
      .order("id")
      .range(start, start + size - 1)
      .returns<{ id: string }[]>();
  });
  return new Set(rows.map((row) => row.id));
}

// Fetch answer content only when quiz mode is requested.
export async function quizItems(workspace: string) {
  const { client, userId, languageId } = await libraryScope(workspace);
  const rows = await pages((start, size) =>
    client
      .from("knowledge_items")
      .select("*", start ? {} : { count: "exact" })
      .eq("user_id", userId)
      .eq("language_id", languageId)
      .is("memorized_at", null)
      .is("deleted_at", null)
      .order("id")
      .range(start, start + size - 1),
  );
  return rows.map(knowledgeRecord);
}
