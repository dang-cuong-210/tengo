import { knowledgeService } from "./knowledge";
import { tagService } from "./tags";
import { collectionService } from "./collections";
import { libraryIdSchema } from "../lib/validation/knowledge";
export async function allPages<T>(
  fetchPage: (offset: number) => Promise<T[]>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 100) {
    const page = await fetchPage(offset);
    rows.push(...page);
    if (page.length < 100) return rows;
  }
}
async function byIds<T>(
  ids: string[],
  load: (ids: string[]) => Promise<T[]>,
): Promise<T[]> {
  const unique = [...new Set(ids)];
  const batches: string[][] = [];
  for (let i = 0; i < unique.length; i += 100)
    batches.push(unique.slice(i, i + 100));
  return (await Promise.all(batches.map(load))).flat();
}
export const libraryService = {
  async home(workspaceId: string) {
    const [counts, recent, collectionCount] = await Promise.all([
      knowledgeService.counts(workspaceId),
      knowledgeService.list(workspaceId, { limit: 6, sortBy: "created_at" }),
      collectionService.count(workspaceId),
    ]);
    return {
      counts,
      recent,
      collectionCount,
      total: Object.values(counts).reduce((sum, n) => sum + n, 0),
    };
  },
  async detail(workspaceId: string, id: string) {
    libraryIdSchema.parse(id);
    const [item, tagLinks, collectionLinks] = await Promise.all([
      knowledgeService.get(workspaceId, id),
      allPages((offset) =>
        tagService.listForItem(workspaceId, id, { limit: 100, offset }),
      ),
      allPages((offset) =>
        collectionService.listForItem(workspaceId, id, { limit: 100, offset }),
      ),
    ]);
    const [tags, collections] = await Promise.all([
      byIds(
        tagLinks.map((link) => link.tag_id),
        (ids) => tagService.getMany(workspaceId, ids),
      ),
      byIds(
        collectionLinks.map((link) => link.collection_id),
        (ids) => collectionService.getMany(workspaceId, ids),
      ),
    ]);
    return { item, tags, collections };
  },
  async collectionPage(
    workspaceId: string,
    collectionId: string,
    offset = 0,
    limit = 30,
  ) {
    const links = await collectionService.listItems(workspaceId, collectionId, {
      offset,
      limit,
    });
    const items = await knowledgeService.getMany(
      workspaceId,
      links.map((link) => link.knowledge_item_id),
    );
    const lookup = new Map(items.filter((item) => !item.memorized_at).map((item) => [item.id, item]));
    return {
      items: links.flatMap((link) => {
        const item = lookup.get(link.knowledge_item_id);
        return item ? [item] : [];
      }),
      hasMore: links.length === limit,
    };
  },
};
