import type { Json } from "../lib/supabase/database.types";
import { knowledgeInputSchema, type KnowledgeInput } from "../lib/validation/knowledge";
import { importRowLimit } from "../lib/validation/knowledgeImport";
import { libraryScope, result } from "./libraryScope";

function validated(values: KnowledgeInput[]) {
  if (values.length < 1 || values.length > importRowLimit)
    throw new Error("Số mục nhập không hợp lệ.");
  const items = values.map((item) => knowledgeInputSchema.parse(item));
  if (items.some((item) => item.kind !== items[0].kind))
    throw new Error("Mỗi lượt nhập chỉ dành cho một loại kiến thức.");
  return items;
}

// Use the existing canonical, owner-scoped database RPC rather than attempting
// to reproduce PostgreSQL's collation and NFKC normalization on the client.
export async function checkImportDuplicates(workspaceId: string, values: KnowledgeInput[]) {
  const items = validated(values);
  const { client, languageId } = await libraryScope(workspaceId);
  const duplicates: boolean[] = [];
  for (let i = 0; i < items.length; i += 8) {
    const checks = await Promise.all(
      items.slice(i, i + 8).map(async (item) =>
        result(await client.rpc("find_knowledge_duplicates", {
          p_language_id: languageId,
          p_kind: item.kind,
          p_title: item.title,
          p_exclude_id: null,
        }).select("id")).length > 0,
      ),
    );
    duplicates.push(...checks);
  }
  return duplicates;
}

// One database INSERT, not N independent writes. Any concurrent duplicate or
// constraint failure rolls back the entire batch. Existing rows are never updated.
export async function createImportBatch(workspaceId: string, values: KnowledgeInput[]) {
  const items = validated(values);
  const { client, userId, languageId } = await libraryScope(workspaceId);
  const rows = result(await client.from("knowledge_items").insert(
    items.map((item) => ({
      ...item,
      attributes: item.attributes as Json,
      user_id: userId,
      language_id: languageId,
    })),
  ).select("id"));
  if (rows.length !== items.length)
    throw new Error("Không xác nhận được số mục đã nhập.");
  return rows.length;
}
