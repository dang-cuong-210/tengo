import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { FolderOpen, ArrowUpRight } from "lucide-react";
import { collectionService } from "../../services/collections";
import { libraryService } from "../../services/library";
import { libraryIdSchema } from "../../lib/validation/knowledge";
import { useLibraryContext } from "./LibraryLayout";
import {
  KnowledgeList,
  LibraryBack,
  LibraryEmpty,
  LibraryError,
  LibraryLoading,
  LibraryMore,
} from "./LibraryUI";
export function CollectionsView() {
  const { userId, workspaceId } = useLibraryContext();
  const query = useInfiniteQuery({
    queryKey: ["library", userId, workspaceId, "collections"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      collectionService.list(workspaceId, { limit: 30, offset: pageParam }),
    getNextPageParam: (last, pages) =>
      last.length === 30 ? pages.length * 30 : undefined,
  });
  const rows = query.data?.pages.flat() ?? [];
  return (
    <>
      <LibraryBack />
      <header className="library-heading">
        <div>
          <p className="library-eyebrow">SẮP XẾP ĐIỀU ĐÃ HỌC</p>
          <h1>Bộ sưu tập</h1>
          <p>Những kiến thức có chung một câu chuyện.</p>
        </div>
      </header>
      {query.isPending ? (
        <LibraryLoading />
      ) : query.isError && !query.data ? (
        <LibraryError error={query.error} retry={() => void query.refetch()} />
      ) : rows.length ? (
        <ul className="collection-list">
          {rows.map((row) => (
            <li key={row.id}>
              <Link
                className="collection-card card"
                to={`/library/collections/${row.id}`}
              >
                <FolderOpen size={25} aria-hidden="true" />
                <h2>{row.name}</h2>
                {row.description && <p>{row.description}</p>}
                <ArrowUpRight size={19} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <LibraryEmpty
          title="Chưa có bộ sưu tập"
          text="Các bộ sưu tập của không gian này sẽ xuất hiện tại đây. Tính năng quản lý sẽ được bổ sung ở giai đoạn sau."
        />
      )}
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
    </>
  );
}
export function CollectionView() {
  const { id } = useParams(),
    { userId, workspaceId, language, timezone } = useLibraryContext(),
    valid = libraryIdSchema.safeParse(id).success;
  const collection = useQuery({
    queryKey: ["library", userId, workspaceId, "collection", id],
    queryFn: () => collectionService.get(workspaceId, id!),
    enabled: valid,
  });
  const query = useInfiniteQuery({
    queryKey: ["library", userId, workspaceId, "collection-items", id],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      libraryService.collectionPage(workspaceId, id!, pageParam),
    getNextPageParam: (last, pages) =>
      last.hasMore ? pages.length * 30 : undefined,
    enabled: valid && collection.isSuccess,
  });
  const back = <LibraryBack to="/library/collections">Bộ sưu tập</LibraryBack>;
  if (!valid)
    return (
      <>
        {back}
        <LibraryEmpty
          title="Không tìm thấy bộ sưu tập"
          text="Liên kết không hợp lệ."
        />
      </>
    );
  if (collection.isPending) return <LibraryLoading />;
  if (collection.isError) {
    const missing =
      "code" in collection.error && collection.error.code === "PGRST116";
    return (
      <>
        {back}
        {missing ? (
          <LibraryEmpty
            title="Không tìm thấy bộ sưu tập"
            text="Bộ sưu tập đã được xóa hoặc không thuộc không gian hiện tại."
          />
        ) : (
          <LibraryError
            error={collection.error}
            retry={() => void collection.refetch()}
          />
        )}
      </>
    );
  }
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <>
      {back}
      <header className="library-heading">
        <div>
          <p className="library-eyebrow">BỘ SƯU TẬP</p>
          <h1>{collection.data.name}</h1>
          {collection.data.description && (
            <p className="detail-text">{collection.data.description}</p>
          )}
        </div>
      </header>
      {query.isPending ? (
        <LibraryLoading />
      ) : query.isError && !query.data ? (
        <LibraryError error={query.error} retry={() => void query.refetch()} />
      ) : items.length ? (
        <KnowledgeList
          items={items}
          languageCode={language.language_code}
          timezone={timezone}
        />
      ) : (
        <LibraryEmpty
          title="Bộ sưu tập chưa có kiến thức"
          text="Kiến thức liên kết với bộ sưu tập này sẽ xuất hiện tại đây."
        />
      )}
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
    </>
  );
}
