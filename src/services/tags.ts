import {
  tagInputSchema,
  libraryIdSchema,
  libraryIdsSchema,
  libraryListSchema,
  type TagInput,
  type LibraryListOptions,
} from "../lib/validation/knowledge";
import { libraryScope, result } from "./libraryScope";
export const tagService = {
  async getMany(workspaceId: string, ids: string[]) {
    const tagIds = libraryIdsSchema.parse(ids);
    if (!tagIds.length) return [];
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return result(
      await client
        .from("tags")
        .select()
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .in("id", tagIds)
        .is("deleted_at", null),
    );
  },
  async create(workspaceId: string, input: TagInput) {
    const payload = tagInputSchema.parse(input);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return result(
      await client
        .from("tags")
        .insert({ ...payload, user_id: userId, language_id: languageId })
        .select()
        .single(),
    );
  },
  async get(workspaceId: string, id: string) {
    const tagId = libraryIdSchema.parse(id);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return result(
      await client
        .from("tags")
        .select()
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .eq("id", tagId)
        .is("deleted_at", null)
        .single(),
    );
  },
  async list(workspaceId: string, options: LibraryListOptions = {}) {
    const { limit, offset, includeDeleted } = libraryListSchema.parse(options);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    let query = client
      .from("tags")
      .select()
      .eq("user_id", userId)
      .eq("language_id", languageId);
    if (!includeDeleted) query = query.is("deleted_at", null);
    return result(
      await query
        .order("normalized_name")
        .order("id")
        .range(offset, offset + limit - 1),
    );
  },
  async update(workspaceId: string, id: string, input: TagInput) {
    const tagId = libraryIdSchema.parse(id),
      payload = tagInputSchema.parse(input);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return result(
      await client
        .from("tags")
        .update(payload)
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .eq("id", tagId)
        .is("deleted_at", null)
        .select()
        .single(),
    );
  },
  async softDelete(workspaceId: string, id: string) {
    const tagId = libraryIdSchema.parse(id);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return result(
      await client
        .from("tags")
        .update({ deleted_at: new Date().toISOString() })
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .eq("id", tagId)
        .is("deleted_at", null)
        .select()
        .single(),
    );
  },
  async restore(workspaceId: string, id: string) {
    const tagId = libraryIdSchema.parse(id);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return result(
      await client
        .from("tags")
        .update({ deleted_at: null })
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .eq("id", tagId)
        .not("deleted_at", "is", null)
        .select()
        .single(),
    );
  },
  async attach(workspaceId: string, itemId: string, tagId: string) {
    const knowledge_item_id = libraryIdSchema.parse(itemId),
      tag_id = libraryIdSchema.parse(tagId);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return result(
      await client
        .from("knowledge_tags")
        .insert({
          user_id: userId,
          language_id: languageId,
          knowledge_item_id,
          tag_id,
        })
        .select()
        .single(),
    );
  },
  async detach(workspaceId: string, itemId: string, tagId: string) {
    const knowledge_item_id = libraryIdSchema.parse(itemId),
      tag_id = libraryIdSchema.parse(tagId);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return result(
      await client
        .from("knowledge_tags")
        .update({ deleted_at: new Date().toISOString() })
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .eq("knowledge_item_id", knowledge_item_id)
        .eq("tag_id", tag_id)
        .is("deleted_at", null)
        .select()
        .single(),
    );
  },
  async listForItem(
    workspaceId: string,
    itemId: string,
    options: LibraryListOptions = {},
  ) {
    const knowledge_item_id = libraryIdSchema.parse(itemId),
      { limit, offset, includeDeleted } = libraryListSchema.parse(options);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    let query = client
      .from("knowledge_tags")
      .select()
      .eq("user_id", userId)
      .eq("language_id", languageId)
      .eq("knowledge_item_id", knowledge_item_id);
    if (!includeDeleted) query = query.is("deleted_at", null);
    return result(await query.order("id").range(offset, offset + limit - 1));
  },
};
