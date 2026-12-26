import { knowledgeService } from "../../services/knowledge";
import { libraryService } from "../../services/library";
import type { KnowledgeKind } from "../../types/knowledge";
import type { LibraryContext } from "./LibraryLayout";
import { readFilters } from "./filters";

export const resultPageSize = 30;
export function knowledgeResultQuery(
  scope: Pick<LibraryContext, "userId" | "workspaceId">,
  kind: KnowledgeKind | undefined,
  filters: ReturnType<typeof readFilters>,
  search = filters.search,
) {
  const fetchPage = (offset: number, limit: number) => knowledgeService.list(scope.workspaceId, {
    kind, search, searchMode: "contains",
    sortBy: filters.sort === "updated" ? "updated_at" : "created_at",
    ascending: filters.sort === "oldest",
    tagIds: filters.tagIds, collectionId: filters.collectionId,
    missingClassification: filters.missingClassification,
    memorized: filters.memorized, favorite: filters.favorite, limit, offset,
  });
  return {
    fetchPage,
    options: {
      queryKey: ["library", scope.userId, scope.workspaceId, "items", kind ?? "all",
        search ?? "", filters.tagIds, filters.collectionId, filters.missingClassification,
        filters.sort, filters.memorized, filters.favorite],
      initialPageParam: 0,
      queryFn: ({pageParam}: {pageParam: number}) => fetchPage(pageParam, resultPageSize),
      getNextPageParam: (last: Awaited<ReturnType<typeof fetchPage>>, pages: Awaited<ReturnType<typeof fetchPage>>[]) =>
        last.length === resultPageSize ? pages.length * resultPageSize : undefined,
    },
  };
}

export function collectionResultQuery(scope: Pick<LibraryContext, "userId" | "workspaceId">, id: string) {
  return {
    queryKey: ["library", scope.userId, scope.workspaceId, "collection-items", id],
    initialPageParam: 0,
    queryFn: ({pageParam}: {pageParam: number}) => libraryService.collectionPage(scope.workspaceId, id, pageParam),
    getNextPageParam: (last: Awaited<ReturnType<typeof libraryService.collectionPage>>, pages: Awaited<ReturnType<typeof libraryService.collectionPage>>[]) =>
      last.hasMore ? pages.length * resultPageSize : undefined,
  };
}
