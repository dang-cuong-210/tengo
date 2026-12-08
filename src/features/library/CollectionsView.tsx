import MetadataManager from "./MetadataManager";
import { CollectionOrganizer } from "./CollectionOrganizer";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useParams } from "react-router-dom";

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
  return <MetadataManager type="collections" />;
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
      <CollectionOrganizer collectionId={id!} />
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
