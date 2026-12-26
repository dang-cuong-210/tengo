import {
  knowledgeKinds,
  libraryIdSchema,
  missingClassificationSchema,
} from "../../lib/validation/knowledge";
import type { KnowledgeKind } from "../../types/knowledge";
export function readFilters(params: URLSearchParams) {
  const kind = params.get("kind");
  const sort = params.get("sort");
  const missing = missingClassificationSchema.safeParse(params.get("missing"));
  return {
    search: (params.get("q") ?? "").replaceAll("\0", "").slice(0, 200),
    kind: knowledgeKinds.includes(kind as KnowledgeKind)
      ? (kind as KnowledgeKind)
      : undefined,
    tagIds: [...new Set(params.getAll("tag"))]
      .filter((id) => libraryIdSchema.safeParse(id).success)
      .slice(0, 10)
      .sort(),
    collectionId: libraryIdSchema.safeParse(params.get("collection")).success
      ? params.get("collection")!
      : undefined,
    missingClassification: missing.success ? missing.data : undefined,
    memorized: params.get("memorized") === "1",
    favorite: params.get("favorite") === "1",
    sort: sort === "oldest" || sort === "updated" ? sort : "newest",
  };
}
