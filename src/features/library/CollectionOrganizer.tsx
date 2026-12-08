import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { collectionService } from "../../services/collections";
import { knowledgeService } from "../../services/knowledge";
import { collectionPositionSchema } from "../../lib/validation/knowledge";
import { useLibraryContext } from "./LibraryLayout";
import { everyPage } from "./LibraryFilters";
import { LibraryError, LibraryLoading } from "./LibraryUI";
import { metadataError } from "./MetadataManager";
export function CollectionOrganizer({
  collectionId,
}: {
  collectionId: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="card library-filter-panel"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>Sắp xếp & gỡ kiến thức</summary>
      {open && <Organizer collectionId={collectionId} />}
    </details>
  );
}
function Organizer({ collectionId }: { collectionId: string }) {
  const { userId, workspaceId } = useLibraryContext(),
    cache = useQueryClient();
  const query = useQuery({
    queryKey: [
      "library",
      userId,
      workspaceId,
      "collection-order",
      collectionId,
    ],
    queryFn: async () => {
      const links = await everyPage((offset) =>
        collectionService.listItems(workspaceId, collectionId, {
          limit: 100,
          offset,
        }),
      );
      const batches = [];
      for (let i = 0; i < links.length; i += 100)
        batches.push(
          knowledgeService.getMany(
            workspaceId,
            links.slice(i, i + 100).map((link) => link.knowledge_item_id),
          ),
        );
      const lookup = new Map(
        (await Promise.all(batches))
          .flat()
          .map((item) => [item.id, item.title]),
      );
      return links.flatMap((link) =>
        lookup.has(link.knowledge_item_id)
          ? [{ ...link, title: lookup.get(link.knowledge_item_id)! }]
          : [],
      );
    },
  });
  const mutation = useMutation({
    mutationFn: async ({ id, position }: { id: string; position?: number }) =>
      position === undefined
        ? collectionService.removeItem(workspaceId, collectionId, id)
        : collectionService.setPosition(
            workspaceId,
            collectionId,
            id,
            collectionPositionSchema.parse(position),
          ),
    onSettled: () =>
      cache.invalidateQueries({ queryKey: ["library", userId, workspaceId] }),
  });
  if (query.isPending) return <LibraryLoading />;
  if (query.isError)
    return (
      <LibraryError error={query.error} retry={() => void query.refetch()} />
    );
  return (
    <div className="metadata-form">
      <p>
        Nhập vị trí từ 0 trở lên rồi lưu. Số nhỏ đứng trước; cùng vị trí được
        sắp xếp ổn định theo mã liên kết. Gỡ khỏi bộ sưu tập không xóa kiến
        thức.
      </p>
      {query.data.length === 0 && (
        <p>Chưa có kiến thức. Mở một kiến thức để gắn vào bộ sưu tập này.</p>
      )}
      {query.data.map((row) => (
        <PositionRow
          key={`${row.id}:${row.position}`}
          title={row.title}
          position={row.position}
          pending={mutation.isPending}
          onSave={(position) =>
            mutation.mutate({ id: row.knowledge_item_id, position })
          }
          onRemove={() => {
            if (window.confirm(`Gỡ “${row.title}” khỏi bộ sưu tập?`))
              mutation.mutate({ id: row.knowledge_item_id });
          }}
        />
      ))}
      {mutation.isPending && <p role="status">Đang cập nhật…</p>}
      {mutation.isError && (
        <p className="error" role="alert">
          {metadataError(mutation.error)}
        </p>
      )}
    </div>
  );
}
function PositionRow({
  title,
  position,
  pending,
  onSave,
  onRemove,
}: {
  title: string;
  position: number;
  pending: boolean;
  onSave: (value: number) => void;
  onRemove: () => void;
}) {
  const [draft, setDraft] = useState(String(position));
  return (
    <form
      className="collection-position"
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = collectionPositionSchema.safeParse(Number(draft));
        if (parsed.success && draft.trim()) onSave(parsed.data);
      }}
    >
      <strong>{title}</strong>
      <label>
        Vị trí của {title}
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={2147483647}
          step={1}
          required
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          disabled={pending}
        />
      </label>
      <div className="metadata-actions">
        <button disabled={pending || draft === String(position)}>
          Lưu vị trí
        </button>
        <button type="button" disabled={pending} onClick={onRemove}>
          Gỡ khỏi bộ sưu tập
        </button>
      </div>
    </form>
  );
}
