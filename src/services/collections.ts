import {
  collectionInputSchema,
  collectionPositionSchema,
  libraryIdSchema,
  libraryIdsSchema,
  libraryListSchema,
  type CollectionInput,
  type LibraryListOptions,
} from "../lib/validation/knowledge";
import { libraryScope, result } from "./libraryScope";
export const collectionService = {
  async count(workspaceId: string) {
    const { client, userId, languageId } = await libraryScope(workspaceId);
    const { count, error } = await client
      .from("collections")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("language_id", languageId)
      .is("deleted_at", null);
    if (error) throw error;
    if (count === null) throw new Error("Collection count unavailable");
    return count;
  },
  async getMany(workspaceId: string, ids: string[]) {
    const collectionIds = libraryIdsSchema.parse(ids);
    if (!collectionIds.length) return [];
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return result(
      await client
        .from("collections")
        .select()
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .in("id", collectionIds)
        .is("deleted_at", null),
    );
  },
  async listForItem(
    workspaceId: string,
    itemId: string,
    options: LibraryListOptions = {},
  ) {
    const knowledge_item_id = libraryIdSchema.parse(itemId),
      { limit, offset } = libraryListSchema.parse(options);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return result(
      await client
        .from("collection_items")
        .select()
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .eq("knowledge_item_id", knowledge_item_id)
        .is("deleted_at", null)
        .order("id")
        .range(offset, offset + limit - 1),
    );
  },
  async create(workspaceId: string, input: CollectionInput) {
    const payload = collectionInputSchema.parse(input);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return result(
      await client
        .from("collections")
        .insert({ ...payload, user_id: userId, language_id: languageId })
        .select()
        .single(),
    );
  },
  async get(workspaceId: string, id: string) {
    const collectionId = libraryIdSchema.parse(id);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return result(
      await client
        .from("collections")
        .select()
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .eq("id", collectionId)
        .is("deleted_at", null)
        .single(),
    );
  },
  async list(workspaceId: string, options: LibraryListOptions = {}) {
    const { limit, offset, includeDeleted } = libraryListSchema.parse(options);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    let query = client
      .from("collections")
      .select()
      .eq("user_id", userId)
      .eq("language_id", languageId);
    if (!includeDeleted) query = query.is("deleted_at", null);
    return result(
      await query
        .order("sort_order")
        .order("id")
        .range(offset, offset + limit - 1),
    );
  },
  async update(workspaceId: string, id: string, input: CollectionInput) {
    const collectionId = libraryIdSchema.parse(id),
      payload = collectionInputSchema.parse(input);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return result(
      await client
        .from("collections")
        .update(payload)
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .eq("id", collectionId)
        .is("deleted_at", null)
        .select()
        .single(),
    );
  },
  async softDelete(workspaceId: string, id: string) {
    const collectionId = libraryIdSchema.parse(id);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return result(
      await client
        .from("collections")
        .update({ deleted_at: new Date().toISOString() })
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .eq("id", collectionId)
        .is("deleted_at", null)
        .select()
        .single(),
    );
  },
  async restore(workspaceId: string, id: string) {
    const collectionId = libraryIdSchema.parse(id);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return result(
      await client
        .from("collections")
        .update({ deleted_at: null })
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .eq("id", collectionId)
        .not("deleted_at", "is", null)
        .select()
        .single(),
    );
  },
  async addItem(
    workspaceId: string,
    collectionId: string,
    itemId: string,
    position = 0,
  ) {
    const collection_id = libraryIdSchema.parse(collectionId),
      knowledge_item_id = libraryIdSchema.parse(itemId),
      order = collectionPositionSchema.parse(position);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return result(
      await client
        .from("collection_items")
        .insert({
          user_id: userId,
          language_id: languageId,
          collection_id,
          knowledge_item_id,
          position: order,
        })
        .select()
        .single(),
    );
  },
  async removeItem(workspaceId: string, collectionId: string, itemId: string) {
    const collection_id = libraryIdSchema.parse(collectionId),
      knowledge_item_id = libraryIdSchema.parse(itemId);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return result(
      await client
        .from("collection_items")
        .update({ deleted_at: new Date().toISOString() })
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .eq("collection_id", collection_id)
        .eq("knowledge_item_id", knowledge_item_id)
        .is("deleted_at", null)
        .select()
        .single(),
    );
  },
  async setPosition(
    workspaceId: string,
    collectionId: string,
    itemId: string,
    position: number,
  ) {
    const collection_id = libraryIdSchema.parse(collectionId),
      knowledge_item_id = libraryIdSchema.parse(itemId),
      order = collectionPositionSchema.parse(position);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return result(
      await client
        .from("collection_items")
        .update({ position: order })
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .eq("collection_id", collection_id)
        .eq("knowledge_item_id", knowledge_item_id)
        .is("deleted_at", null)
        .select()
        .single(),
    );
  },
  async listItems(
    workspaceId: string,
    collectionId: string,
    options: LibraryListOptions = {},
  ) {
    const collection_id = libraryIdSchema.parse(collectionId),
      { limit, offset, includeDeleted } = libraryListSchema.parse(options);
    const { client, userId, languageId } = await libraryScope(workspaceId);
    let query = client
      .from("collection_items")
      .select()
      .eq("user_id", userId)
      .eq("language_id", languageId)
      .eq("collection_id", collection_id);
    if (!includeDeleted) query = query.is("deleted_at", null);
    return result(
      await query
        .order("position")
        .order("id")
        .range(offset, offset + limit - 1),
    );
  },
};
