import { levelLabel } from "./levels";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Tag, Collection } from "../../types/knowledge";
import { tagService } from "../../services/tags";
import { collectionService } from "../../services/collections";
import { useLibraryContext } from "./LibraryLayout";
import { useLibraryMetadata } from "./LibraryFilters";
import { metadataError } from "./MetadataManager";
import { LibraryError, LibraryLoading } from "./LibraryUI";
type RelationshipChange = {
  type: "tag" | "collection";
  id: string;
  checked: boolean;
};
export function ItemRelationships({
  itemId,
  tags,
  collections,
}: {
  itemId: string;
  tags: Tag[];
  collections: Collection[];
}) {
  const scope = useLibraryContext(),
    cache = useQueryClient(),
    metadata = useLibraryMetadata();
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState<RelationshipChange | null>(null);
  const mutation = useMutation({
    mutationFn: async ({ type, id, checked }: RelationshipChange) => {
      if (type === "tag")
        return checked
          ? tagService.attach(scope.workspaceId, itemId, id)
          : tagService.detach(scope.workspaceId, itemId, id);
      return checked
        ? collectionService.addItem(scope.workspaceId, id, itemId)
        : collectionService.removeItem(scope.workspaceId, id, itemId);
    },
    onSettled: async (_data, error) => {
      try {
        await cache.invalidateQueries({
          queryKey: ["library", scope.userId, scope.workspaceId],
        });
      } finally {
        if (error) setPending(null);
      }
    },
  });
  // Keep the immediate choice until the parent has rendered the confirmed
  // refetch. Query observer delivery can lag invalidateQueries' promise.
  if (pending && !mutation.isPending) {
    const confirmed =
      pending.type === "tag"
        ? tags.some((row) => row.id === pending.id)
        : collections.some((row) => row.id === pending.id);
    if (confirmed === pending.checked) setPending(null);
  }
  const change = (value: RelationshipChange) => {
    if (pending) return;
    // React Query batches observer notifications; reflect the user's action in
    // this event before the browser restores a controlled checkbox's value.
    setPending(value);
    mutation.mutate(value);
  };
  const selected = (
    type: "tag" | "collection",
    id: string,
    current: boolean,
  ) =>
    pending?.type === type && pending.id === id ? pending.checked : current;
  return (
    <details className="card library-filter-panel">
      <summary>Gắn chủ đề, cấp độ & tags</summary>
      {metadata.isPending ? (
        <LibraryLoading />
      ) : metadata.isError ? (
        <LibraryError
          error={metadata.error}
          retry={() => void metadata.refetch()}
        />
      ) : (
        <div className="metadata-form">
          <label>
            Tìm tag đã có
            <input
              type="search"
              value={search}
              maxLength={80}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Nhập để tìm tag…"
            />
          </label>
          <fieldset>
            <legend>Tags & cấp độ · có thể chọn nhiều</legend>
            <div className="metadata-options">
              {metadata.data.tags
                .filter((tag) =>
                  (levelLabel(tag.name) ?? tag.name)
                    .normalize("NFKC")
                    .toLocaleLowerCase()
                    .includes(search.normalize("NFKC").toLocaleLowerCase()),
                )
                .map((tag) => (
                  <label key={tag.id}>
                    <input
                      type="checkbox"
                      disabled={pending !== null}
                      checked={selected(
                        "tag",
                        tag.id,
                        tags.some((row) => row.id === tag.id),
                      )}
                      onChange={(e) =>
                        change({
                          type: "tag",
                          id: tag.id,
                          checked: e.target.checked,
                        })
                      }
                    />
                    <span
                      className="tag-dot"
                      style={{ backgroundColor: tag.color ?? "var(--primary)" }}
                    />
                    {levelLabel(tag.name) && (
                      <small aria-hidden="true">Cấp độ</small>
                    )}
                    {levelLabel(tag.name) ?? tag.name}
                  </label>
                ))}
            </div>
            <div className="metadata-actions">
              <Link to="/library/levels">Quản lý cấp độ</Link>
              <Link to="/library/tags">Quản lý tags</Link>
            </div>
          </fieldset>
          <fieldset>
            <legend>Chủ đề · Bộ sưu tập · có thể chọn nhiều</legend>
            <div className="metadata-options">
              {metadata.data.collections.map((collection) => (
                <label key={collection.id}>
                  <input
                    type="checkbox"
                    disabled={pending !== null}
                    checked={selected(
                      "collection",
                      collection.id,
                      collections.some((row) => row.id === collection.id),
                    )}
                    onChange={(e) =>
                      change({
                        type: "collection",
                        id: collection.id,
                        checked: e.target.checked,
                      })
                    }
                  />
                  {collection.name}
                </label>
              ))}
            </div>
            <Link to="/library/topics">Quản lý chủ đề</Link>
          </fieldset>
          {pending !== null && <p role="status">Đang cập nhật liên kết…</p>}
          {mutation.isError && (
            <p className="error" role="alert">
              {metadataError(mutation.error)}
            </p>
          )}
        </div>
      )}
    </details>
  );
}
