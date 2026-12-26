import type { KnowledgeListOptions } from "../lib/validation/knowledge";
import {
  exportByteLimit, exportItemLimit, exportPayload,
  type ExportFormat, type ExportRelations, type ExportStatus,
} from "../lib/validation/knowledgeExport";
import type { KnowledgeItem, KnowledgeKind } from "../types/knowledge";
import { libraryScope, result } from "./libraryScope";
import { knowledgeService } from "./knowledge";

type Options = {
  kind: KnowledgeKind | "all";
  status: ExportStatus;
  format: ExportFormat;
  filters?: Pick<KnowledgeListOptions, "search" | "tagIds" | "collectionId" | "missingClassification">;
};
const pageSize = 100;
function chunks<T>(values: T[]) {
  const output: T[][] = [];
  for (let i = 0; i < values.length; i += pageSize) output.push(values.slice(i, i + pageSize));
  return output;
}

export async function loadKnowledgeExport(
  workspaceId: string, expectedUserId: string, options: Options,
  shouldContinue: () => boolean,
) {
  function check() {
    if (!shouldContinue()) throw new Error("Đã hủy xuất tệp.");
  }
  check();
  const { client, userId, languageId } = await libraryScope(workspaceId);
  if (userId !== expectedUserId) throw new Error("Phiên đăng nhập đã thay đổi.");
  const items: KnowledgeItem[] = [], ids = new Set<string>();
  let bytes = 0;
  for (let offset = 0; ; offset += pageSize) {
    check();
    const page = await knowledgeService.list(workspaceId, {
      ...options.filters,
      kind: options.kind === "all" ? undefined : options.kind,
      favorite: options.status === "favorite" || options.status === "favorite_remembered",
      memorized: options.status === "remembered" || options.status === "favorite_remembered",
      includeMemorized: options.status === "all",
      searchMode: "contains", sortBy: "created_at", ascending: true,
      limit: pageSize, offset,
    });
    check();
    for (const item of page) {
      if (item.user_id !== userId || item.language_id !== languageId || item.deleted_at || ids.has(item.id))
        throw new Error("Dữ liệu đã thay đổi khi xuất. Vui lòng thử lại.");
      ids.add(item.id);
      items.push(item);
      bytes += new TextEncoder().encode(JSON.stringify(exportPayload(item))).byteLength;
      if (items.length > exportItemLimit) throw new Error("Tối đa 3.000 mục mỗi lần xuất. Hãy thu hẹp phạm vi.");
      if (bytes > exportByteLimit) throw new Error("Dữ liệu vượt quá 10 MB. Hãy thu hẹp phạm vi.");
    }
    if (page.length < pageSize) break;
  }
  const relations: ExportRelations = { tags: Object.create(null), topics: Object.create(null) };
  if (options.format === "json") {
    let relationCount = 0;
    async function readPages<T>(load: (from: number, to: number) => PromiseLike<{data: T[] | null; error: unknown}>) {
      const output: T[] = [];
      for (let offset = 0; ; offset += pageSize) {
        check();
        const page = result(await load(offset, offset + pageSize - 1));
        check();
        relationCount += page.length;
        if (relationCount > 30000) throw new Error("Có quá nhiều liên kết. Hãy thu hẹp phạm vi.");
        output.push(...page);
        if (page.length < pageSize) return output;
      }
    }
    for (const batch of chunks([...ids])) {
      const tagLinks = await readPages((from, to) => client.from("knowledge_tags")
        .select("id,knowledge_item_id,tag_id").eq("user_id", userId).eq("language_id", languageId)
        .is("deleted_at", null).in("knowledge_item_id", batch).order("id").range(from, to));
      const topicLinks = await readPages((from, to) => client.from("collection_items")
        .select("id,knowledge_item_id,collection_id,position").eq("user_id", userId).eq("language_id", languageId)
        .is("deleted_at", null).in("knowledge_item_id", batch).order("id").range(from, to));
      const tags = new Map<string, { name: string; color: string | null }>();
      const topics = new Map<string, { name: string; description: string }>();
      for (const group of chunks([...new Set(tagLinks.map(link => link.tag_id))])) {
        check();
        const rows = result(await client.from("tags").select("id,name,color")
          .eq("user_id", userId).eq("language_id", languageId).is("deleted_at", null).in("id", group));
        for (const row of rows) tags.set(row.id, {name: row.name, color: row.color});
      }
      for (const group of chunks([...new Set(topicLinks.map(link => link.collection_id))])) {
        check();
        const rows = result(await client.from("collections").select("id,name,description")
          .eq("user_id", userId).eq("language_id", languageId).is("deleted_at", null).in("id", group));
        for (const row of rows) topics.set(row.id, {name: row.name, description: row.description});
      }
      for (const link of tagLinks) {
        const tag = tags.get(link.tag_id);
        if (tag && ids.has(link.knowledge_item_id)) (relations.tags[link.knowledge_item_id] ??= []).push(tag);
      }
      for (const link of topicLinks) {
        const topic = topics.get(link.collection_id);
        if (topic && ids.has(link.knowledge_item_id))
          (relations.topics[link.knowledge_item_id] ??= []).push({...topic, position: link.position});
      }
    }
  }
  check();
  const { data, error } = await client.auth.getUser();
  if (error) throw error;
  if (data.user?.id !== userId) throw new Error("Phiên đăng nhập đã thay đổi.");
  check();
  return { items, relations };
}
