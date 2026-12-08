import { db } from "../lib/supabase/client";
import {
  libraryIdSchema,
  knowledgeInputSchema,
} from "../lib/validation/knowledge";
import type { KnowledgeItem, KnowledgeItemRow } from "../types/knowledge";

export async function libraryScope(workspaceId: string) {
  const languageId = libraryIdSchema.parse(workspaceId);
  const client = db();
  const { data, error } = await client.auth.getUser();
  if (error) throw error;
  if (!data.user) throw { code: "session_not_found" };
  return { client, userId: data.user.id, languageId };
}
export function result<T>({
  data,
  error,
}: {
  data: T;
  error: unknown;
}): NonNullable<T> {
  if (error) throw error;
  if (data === null || data === undefined)
    throw new Error("Library record unavailable");
  return data;
}
export function knowledgeRecord(row: KnowledgeItemRow): KnowledgeItem {
  const { kind, title, meaning, notes, attributes } = row;
  return {
    ...row,
    ...knowledgeInputSchema.parse({ kind, title, meaning, notes, attributes }),
  };
}
export class KnowledgeDuplicateError extends Error {
  readonly code = "knowledge_duplicate";
  constructor() {
    super("Kiến thức cùng loại và tiêu đề đã tồn tại trong workspace này.");
  }
}
export function knowledgeResult<T>(response: {
  data: T;
  error: unknown;
}): NonNullable<T> {
  const error = response.error;
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    error.code === "23505"
  )
    throw new KnowledgeDuplicateError();
  return result(response);
}
