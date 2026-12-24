import { useSearchParams } from "react-router-dom";
import { readFilters } from "./filters";
import { useInfiniteQuery } from "@tanstack/react-query";
import { knowledgeService } from "../../services/knowledge";
import type { KnowledgeKind } from "../../types/knowledge";
import { useLibraryContext } from "./LibraryLayout";
import {
  KnowledgeList,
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
  const { userId, workspaceId, language, timezone } = useLibraryContext();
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
      filters.sort,
      filters.memorized,
      filters.favorite,
    ],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      knowledgeService.list(workspaceId, {
        kind,
        search,
        searchMode: "contains",
        sortBy: filters.sort === "updated" ? "updated_at" : "created_at",
        ascending: filters.sort === "oldest",
        tagIds: filters.tagIds,
        collectionId: filters.collectionId,
        memorized: filters.memorized,
        favorite: filters.favorite,
        limit: 30,
        offset: pageParam,
      }),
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
      {items.length ? (
        <KnowledgeList
          items={items}
          languageCode={language.language_code}
          timezone={timezone}
        />
      ) : (
        <LibraryEmpty
          title={search ? "Chưa tìm thấy kiến thức" : filters.favorite ? "Chưa có mục yêu thích" : "Chưa có kiến thức"}
          text={
            search
              ? "Thử một từ khóa hoặc cách đọc khác trong không gian hiện tại."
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
