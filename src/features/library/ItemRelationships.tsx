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
  const mutation = useMutation({
    mutationFn: async ({
      type,
      id,
      checked,
    }: {
      type: "tag" | "collection";
      id: string;
      checked: boolean;
    }) => {
      if (type === "tag")
        return checked
          ? tagService.attach(scope.workspaceId, itemId, id)
          : tagService.detach(scope.workspaceId, itemId, id);
      return checked
        ? collectionService.addItem(scope.workspaceId, id, itemId)
        : collectionService.removeItem(scope.workspaceId, id, itemId);
    },
    onSettled: () =>
      cache.invalidateQueries({
        queryKey: ["library", scope.userId, scope.workspaceId],
      }),
  });
  const selected = (
    type: "tag" | "collection",
    id: string,
    current: boolean,
  ) =>
    mutation.isPending &&
    mutation.variables?.type === type &&
    mutation.variables.id === id
      ? mutation.variables.checked
      : current;
  return (
    <details className="card library-filter-panel">
      <summary>Gắn tags & bộ sưu tập</summary>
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
            <legend>Tags · có thể chọn nhiều</legend>
            <div className="metadata-options">
              {metadata.data.tags
                .filter((tag) =>
                  tag.name
                    .normalize("NFKC")
                    .toLocaleLowerCase()
                    .includes(search.normalize("NFKC").toLocaleLowerCase()),
                )
                .map((tag) => (
                  <label key={tag.id}>
                    <input
                      type="checkbox"
                      disabled={mutation.isPending}
                      checked={selected(
                        "tag",
                        tag.id,
                        tags.some((row) => row.id === tag.id),
                      )}
                      onChange={(e) =>
                        mutation.mutate({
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
                    {tag.name}
                  </label>
                ))}
            </div>
            <Link to="/library/tags">Quản lý tags</Link>
          </fieldset>
          <fieldset>
            <legend>Bộ sưu tập · có thể chọn nhiều</legend>
            <div className="metadata-options">
              {metadata.data.collections.map((collection) => (
                <label key={collection.id}>
                  <input
                    type="checkbox"
                    disabled={mutation.isPending}
                    checked={selected(
                      "collection",
                      collection.id,
                      collections.some((row) => row.id === collection.id),
                    )}
                    onChange={(e) =>
                      mutation.mutate({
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
            <Link to="/library/collections">Quản lý bộ sưu tập</Link>
          </fieldset>
          {mutation.isPending && <p role="status">Đang cập nhật liên kết…</p>}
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
