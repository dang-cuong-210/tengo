import type { Json } from "../lib/supabase/database.types";
import {
  knowledgeInputSchema,
  knowledgeListSchema,
  libraryIdSchema,
  libraryIdsSchema,
  knowledgeKinds,
  type KnowledgeInput,
  type KnowledgeListOptions,
} from "../lib/validation/knowledge";
import {
  libraryScope,
  result,
  knowledgeRecord,
  knowledgeResult,
} from "./libraryScope";
import { librarySearchFilter } from "./librarySearch";
import type { KnowledgeKind, KnowledgeItemRow } from "../types/knowledge";
// Match the existing bulk_knowledge_edit definition against normalized tag names.
const classificationLevelPattern =
  "^(n[1-5]|hsk[[:space:]]*[1-9]|[abc][12]|level[[:space:]]*:[[:space:]]*[^[:space:]].*)$";
export const knowledgeService = {
  async counts(workspaceId: string): Promise<Record<KnowledgeKind, number>> {
    const { client, userId, languageId } = await libraryScope(workspaceId);
    const counts = await Promise.all(
      knowledgeKinds.map(async (kind) => {
        const { count, error } = await client
          .from("knowledge_items")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .eq("language_id", languageId)
          .eq("kind", kind)
          .is("memorized_at", null)
          .is("deleted_at", null);
        if (error) throw error;
        if (count === null) throw new Error("Knowledge count unavailable");
        return [kind, count] as const;
      }),
    );
    return Object.fromEntries(counts) as Record<KnowledgeKind, number>;
  },
  async getMany(workspaceId: string, ids: string[]) {
    const itemIds = libraryIdsSchema.parse(ids);
    if (!itemIds.length) return [];
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return result(
      await client
        .from("knowledge_items")
        .select()
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .in("id", itemIds)
        .is("deleted_at", null),
    ).map(knowledgeRecord);
  },
  async setMemorized(workspaceId: string, id: string, memorized: boolean) {
    const itemId = libraryIdSchema.parse(id);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return knowledgeRecord(result(await client
      .from("knowledge_items")
      .update({ memorized_at: memorized ? new Date().toISOString() : null })
      .eq("user_id", userId)
      .eq("language_id", languageId)
      .eq("id", itemId)
      .is("deleted_at", null)
      .select()
      .single()));
  },
  async setFavorite(workspaceId: string, id: string, favorite: boolean) {
    const itemId = libraryIdSchema.parse(id);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return knowledgeRecord(result(await client
      .from("knowledge_items")
      .update({ favorite_at: favorite ? new Date().toISOString() : null })
      .eq("user_id", userId)
      .eq("language_id", languageId)
      .eq("id", itemId)
      .is("deleted_at", null)
      .select()
      .single()));
  },
  async create(workspaceId: string, input: KnowledgeInput) {
    const payload = knowledgeInputSchema.parse(input);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return knowledgeRecord(
      knowledgeResult(
        await client
          .from("knowledge_items")
          .insert({
            ...payload,
            attributes: payload.attributes as Json,
            user_id: userId,
            language_id: languageId,
          })
          .select()
          .single(),
      ),
    );
  },
  async get(workspaceId: string, id: string) {
    const itemId = libraryIdSchema.parse(id);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return knowledgeRecord(
      result(
        await client
          .from("knowledge_items")
          .select()
          .eq("user_id", userId)
          .eq("language_id", languageId)
          .eq("id", itemId)
          .is("deleted_at", null)
          .single(),
      ),
    );
  },
  async list(workspaceId: string, options: KnowledgeListOptions = {}) {
    const {
      limit,
      offset,
      includeDeleted,
      kind,
      search,
      searchMode,
      sortBy,
      ascending,
      tagIds,
      collectionId,
      missingClassification,
      favorite,
      memorized,
      includeMemorized,
    } = knowledgeListSchema.parse(options);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    // Empty inner embeds constrain the parent before pagination. One alias per
    // tag gives AND semantics without truncating relationship IDs client-side.
    const tags = [...new Set(tagIds)];
    const embeds = tags.map((_, i) => `filter_tag_${i}:knowledge_tags!inner()`);
    if (collectionId) embeds.push("filter_collection:collection_items!inner()");
    const checkLevel = !!missingClassification && missingClassification !== "topic";
    const checkTopic = !!missingClassification && missingClassification !== "level";
    // Outer embeds support anti-joins. Inner nested parents ensure tombstoned
    // tags/collections and ordinary (non-level) tags cannot count as classified.
    if (checkLevel)
      embeds.push("classification_level:knowledge_tags(tags!inner(id))");
    if (checkTopic)
      embeds.push("classification_topic:collection_items(collections!inner(id))");
    let query = client
      .from("knowledge_items")
      .select(["*", ...embeds].join(","))
      .eq("user_id", userId)
      .eq("language_id", languageId);
    tags.forEach((id, i) => {
      query = query
        .eq(`filter_tag_${i}.tag_id`, id)
        .eq(`filter_tag_${i}.user_id`, userId)
        .eq(`filter_tag_${i}.language_id`, languageId)
        .is(`filter_tag_${i}.deleted_at`, null);
    });
    if (collectionId)
      query = query
        .eq("filter_collection.collection_id", collectionId)
        .eq("filter_collection.user_id", userId)
        .eq("filter_collection.language_id", languageId)
        .is("filter_collection.deleted_at", null);
    if (checkLevel)
      query = query
        .eq("classification_level.user_id", userId)
        .eq("classification_level.language_id", languageId)
        .is("classification_level.deleted_at", null)
        .is("classification_level.tags.deleted_at", null)
        .filter("classification_level.tags.normalized_name", "match", classificationLevelPattern);
    if (checkTopic)
      query = query
        .eq("classification_topic.user_id", userId)
        .eq("classification_topic.language_id", languageId)
        .is("classification_topic.deleted_at", null)
        .is("classification_topic.collections.deleted_at", null);
    if (missingClassification !== "either") {
      if (checkLevel) query = query.filter("classification_level", "is", "null");
      if (checkTopic) query = query.filter("classification_topic", "is", "null");
    }
    if (!includeDeleted) query = query.is("deleted_at", null);
    if (favorite) query = query.not("favorite_at", "is", null);
    if (memorized) query = query.not("memorized_at", "is", null);
    else if (!favorite && !includeMemorized) query = query.is("memorized_at", null);
    if (kind) query = query.eq("kind", kind);
    const missingEither = "classification_level.is.null,classification_topic.is.null";
    if (missingClassification === "either") {
      // Use a single OR tree: missing either AND literal substring search.
      query = query.or(
        search && searchMode === "contains"
          ? `and(or(${missingEither}),or(${librarySearchFilter(search)}))`
          : missingEither,
      );
    } else if (search && searchMode === "contains")
      query = query.or(librarySearchFilter(search));
    if (search && searchMode !== "contains")
      query = query.textSearch("search_vector", search, {
        config: "simple",
        type: "websearch",
      });
    return result(
      await query
        .order(sortBy, { ascending })
        .order("id")
        .range(offset, offset + limit - 1),
    ).map((row) => knowledgeRecord(row as unknown as KnowledgeItemRow));
  },
  // Replace editable fields atomically: attributes always match the supplied kind.
  async update(
    workspaceId: string,
    id: string,
    input: KnowledgeInput,
    expectedUpdatedAt?: string,
  ) {
    const itemId = libraryIdSchema.parse(id),
      payload = knowledgeInputSchema.parse(input);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    if (expectedUpdatedAt && !Number.isFinite(Date.parse(expectedUpdatedAt)))
      throw new Error("Invalid knowledge revision");
    let query = client
      .from("knowledge_items")
      .update({ ...payload, attributes: payload.attributes as Json })
      .eq("user_id", userId)
      .eq("language_id", languageId)
      .eq("id", itemId)
      .is("deleted_at", null);
    if (expectedUpdatedAt) query = query.eq("updated_at", expectedUpdatedAt);
    return knowledgeRecord(knowledgeResult(await query.select().single()));
  },
  async softDelete(workspaceId: string, id: string) {
    const itemId = libraryIdSchema.parse(id);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return knowledgeRecord(
      result(
        await client
          .from("knowledge_items")
          .update({ deleted_at: new Date().toISOString() })
          .eq("user_id", userId)
          .eq("language_id", languageId)
          .eq("id", itemId)
          .is("deleted_at", null)
          .select()
          .single(),
      ),
    );
  },
  async restore(workspaceId: string, id: string) {
    const itemId = libraryIdSchema.parse(id);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return knowledgeRecord(
      knowledgeResult(
        await client
          .from("knowledge_items")
          .update({ deleted_at: null })
          .eq("user_id", userId)
          .eq("language_id", languageId)
          .eq("id", itemId)
          .not("deleted_at", "is", null)
          .select()
          .single(),
      ),
    );
  },
};
