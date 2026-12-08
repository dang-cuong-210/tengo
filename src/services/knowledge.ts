import type { Json } from "../lib/supabase/database.types";
import {
  knowledgeInputSchema,
  knowledgeListSchema,
  libraryIdSchema,
  type KnowledgeInput,
  type KnowledgeListOptions,
} from "../lib/validation/knowledge";
import {
  libraryScope,
  result,
  knowledgeRecord,
  knowledgeResult,
} from "./libraryScope";
export const knowledgeService = {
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
    const { limit, offset, includeDeleted, kind, search } =
      knowledgeListSchema.parse(options);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    let query = client
      .from("knowledge_items")
      .select()
      .eq("user_id", userId)
      .eq("language_id", languageId);
    if (!includeDeleted) query = query.is("deleted_at", null);
    if (kind) query = query.eq("kind", kind);
    if (search)
      query = query.textSearch("search_vector", search, {
        config: "simple",
        type: "websearch",
      });
    return result(
      await query
        .order("updated_at", { ascending: false })
        .order("id")
        .range(offset, offset + limit - 1),
    ).map(knowledgeRecord);
  },
  // Replace editable fields atomically: attributes always match the supplied kind.
  async update(workspaceId: string, id: string, input: KnowledgeInput) {
    const itemId = libraryIdSchema.parse(id),
      payload = knowledgeInputSchema.parse(input);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return knowledgeRecord(
      knowledgeResult(
        await client
          .from("knowledge_items")
          .update({ ...payload, attributes: payload.attributes as Json })
          .eq("user_id", userId)
          .eq("language_id", languageId)
          .eq("id", itemId)
          .is("deleted_at", null)
          .select()
          .single(),
      ),
    );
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
