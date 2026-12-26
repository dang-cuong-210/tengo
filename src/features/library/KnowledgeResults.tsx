import { BulkKnowledgeList } from "./BulkKnowledgeList";
import { bulkLimit } from "../../services/bulkKnowledge";
import { useSearchParams } from "react-router-dom";
import { readFilters } from "./filters";
import { useInfiniteQuery } from "@tanstack/react-query";
import { knowledgeService } from "../../services/knowledge";
import type { KnowledgeKind } from "../../types/knowledge";
import { useLibraryContext } from "./LibraryLayout";
import {
  LibraryEmpty,
  LibraryError,
  LibraryLoading,
  LibraryMore,
} from "./LibraryUI";
export function KnowledgeResults({
  kind: initialKind,
  search: initialSearch,
}: {
  kind?: KnowledgeKind;
  search?: string;
}) {
  const [params] = useSearchParams(),
    filters = readFilters(params);
  const kind = initialKind ?? filters.kind,
    search = initialSearch ?? filters.search;
  const { userId, workspaceId } = useLibraryContext();
  const fetchPage = (offset: number, limit: number) =>
    knowledgeService.list(workspaceId, {
      kind,
      search,
      searchMode: "contains",
      sortBy: filters.sort === "updated" ? "updated_at" : "created_at",
      ascending: filters.sort === "oldest",
      tagIds: filters.tagIds,
      collectionId: filters.collectionId,
      missingClassification: filters.missingClassification,
      memorized: filters.memorized,
      favorite: filters.favorite,
      limit,
      offset,
    });
  const query = useInfiniteQuery({
    queryKey: [
      "library",
      userId,
      workspaceId,
      "items",
      kind ?? "all",
      search ?? "",
      filters.tagIds,
      filters.collectionId,
      filters.missingClassification,
      filters.sort,
      filters.memorized,
      filters.favorite,
    ],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => fetchPage(pageParam, 30),
    getNextPageParam: (last, pages) =>
      last.length === 30 ? pages.length * 30 : undefined,
  });
  if (query.isPending) return <LibraryLoading />;
  if (query.isError && !query.data)
    return (
      <LibraryError error={query.error} retry={() => void query.refetch()} />
    );
  const items = query.data?.pages.flat() ?? [];
  return (
    <section aria-label={search ? "Kết quả tìm kiếm" : "Danh sách kiến thức"}>
      {search && (
        <div className="library-section-heading">
          <h2>Kết quả tìm kiếm</h2>
          <span>“{search}”</span>
        </div>
      )}
      {
        <BulkKnowledgeList
          key={JSON.stringify([workspaceId, kind, search, filters])}
          items={items}
          loadAll={async () => {
            const ids: string[] = [];
            for (let offset = 0; offset <= bulkLimit; offset += 100) {
              const page = await fetchPage(offset, 100);
              ids.push(...page.map((item) => item.id));
              if (ids.length > bulkLimit) throw new Error("Too many items");
              if (page.length < 100) return [...new Set(ids)];
            }
            throw new Error("Too many items");
          }}
        />
      }
      {!items.length && (
        <LibraryEmpty
          title={
            search
              ? "Chưa tìm thấy kiến thức"
              : filters.missingClassification
                ? "Không có mục nào thiếu phân loại"
                : filters.favorite
                  ? "Chưa có mục yêu thích"
                  : "Chưa có kiến thức"
          }
          text={
            search
              ? "Thử một từ khóa hoặc cách đọc khác trong không gian hiện tại."
              : filters.missingClassification
                ? "Thử thay đổi bộ lọc để xem thêm kiến thức."
                : filters.favorite
                  ? "Nhấn ngôi sao bên cạnh kiến thức để lưu vào đây."
                  : "Kiến thức được thêm vào danh mục này sẽ xuất hiện tại đây."
          }
        />
      )}
      <p className="library-sort">
        {filters.sort === "oldest"
          ? "Cũ nhất trước"
          : filters.sort === "updated"
            ? "Cập nhật gần đây"
            : "Mới nhất trước · theo thời gian tạo"}
      </p>
      {query.isFetchNextPageError ? (
        <LibraryError
          error={query.error}
          retry={() => void query.fetchNextPage()}
        />
      ) : (
        query.hasNextPage && (
          <LibraryMore
            pending={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          />
        )
      )}
    </section>
  );
}
