import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { tagService } from "../../services/tags";
import { collectionService } from "../../services/collections";
import {
  tagInputSchema,
  collectionInputSchema,
} from "../../lib/validation/knowledge";
import { useLibraryContext } from "./LibraryLayout";
import { useLibraryMetadata } from "./LibraryFilters";
import { LibraryBack, LibraryError, LibraryLoading } from "./LibraryUI";
import { knowledgeWriteError } from "./editorModel";
export function metadataError(error: unknown) {
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    error.code === "23505"
  )
    return "Tên này đã tồn tại trong không gian hiện tại. Vui lòng chọn tên khác.";
  return knowledgeWriteError(error);
}
export default function MetadataManager({
  type = "tags",
}: {
  type?: "tags" | "collections";
}) {
  const query = useLibraryMetadata(),
    scope = useLibraryContext(),
    cache = useQueryClient();
  const tags = type === "tags",
    label = tags ? "tag" : "bộ sưu tập";
  const [editing, setEditing] = useState<string | null>(null),
    [name, setName] = useState(""),
    [color, setColor] = useState("#B83B36"),
    [description, setDescription] = useState(""),
    [validation, setValidation] = useState("");
  const dialog = useRef<HTMLDialogElement>(null),
    [deleting, setDeleting] = useState<{ id: string; name: string } | null>(
      null,
    );
  const reset = () => {
    setEditing(null);
    setName("");
    setDescription("");
    setColor("#B83B36");
    setValidation("");
  };
  const invalidate = () =>
    cache.invalidateQueries({
      queryKey: ["library", scope.userId, scope.workspaceId],
    });
  const save = useMutation({
    mutationFn: async () => {
      if (tags) {
        const input = tagInputSchema.parse({ name, color });
        return editing
          ? tagService.update(scope.workspaceId, editing, input)
          : tagService.create(scope.workspaceId, input);
      }
      const old = query.data?.collections.find((row) => row.id === editing);
      const input = collectionInputSchema.parse({
        name,
        description,
        sort_order: old?.sort_order ?? 0,
      });
      return editing
        ? collectionService.update(scope.workspaceId, editing, input)
        : collectionService.create(scope.workspaceId, input);
    },
    onSuccess: () => {
      reset();
      void invalidate();
    },
  });
  const remove = useMutation({
    mutationFn: async () => {
      if (!deleting) throw new Error();
      return tags
        ? tagService.softDelete(scope.workspaceId, deleting.id)
        : collectionService.softDelete(scope.workspaceId, deleting.id);
    },
    onSuccess: () => {
      dialog.current?.close();
      if (editing === deleting?.id) reset();
      setDeleting(null);
      void invalidate();
    },
  });
  const busy = save.isPending || remove.isPending;
  const rows = tags ? query.data?.tags : query.data?.collections;
  return (
    <>
      <LibraryBack />
      <header className="library-heading">
        <div>
          <p className="library-eyebrow">SẮP XẾP ĐIỀU ĐÃ HỌC</p>
          <h1>{tags ? "Tags" : "Bộ sưu tập"}</h1>
          <p>Chỉ dành cho không gian {scope.language.name} hiện tại.</p>
        </div>
      </header>
      <form
        className="card metadata-form"
        aria-label={editing ? `Chỉnh sửa ${label}` : `Tạo ${label}`}
        onSubmit={(event) => {
          event.preventDefault();
          const parsed = tags
            ? tagInputSchema.safeParse({ name, color })
            : collectionInputSchema.safeParse({ name, description });
          if (!parsed.success) {
            setValidation(
              tags
                ? "Nhập tên tag từ 1 đến 80 ký tự và màu hợp lệ."
                : "Nhập tên từ 1 đến 120 ký tự; mô tả tối đa 2.000 ký tự.",
            );
            return;
          }
          setValidation("");
          if (!busy) save.mutate();
        }}
      >
        <h2>{editing ? "Chỉnh sửa" : "Tạo mới"}</h2>
        <label>
          Tên {label}
          <input
            value={name}
            required
            maxLength={tags ? 80 : 120}
            disabled={busy}
            onChange={(e) => {
              setName(e.target.value);
              save.reset();
            }}
          />
        </label>
        {tags && name.trim() && (
          <div className="metadata-suggestions" aria-label="Tags đã tồn tại">
            <p>Tags đã có phù hợp với tên bạn nhập:</p>
            <ul>
              {query.data?.tags
                .filter(
                  (row) =>
                    row.id !== editing &&
                    row.name
                      .normalize("NFKC")
                      .toLowerCase()
                      .includes(name.trim().normalize("NFKC").toLowerCase()),
                )
                .map((row) => (
                  <li key={row.id}>
                    <span
                      className="tag-dot"
                      style={{ backgroundColor: row.color ?? "var(--primary)" }}
                    />
                    {row.name}
                  </li>
                ))}
            </ul>
          </div>
        )}
        {tags ? (
          <label>
            Màu tag
            <input
              type="color"
              value={color}
              disabled={busy}
              onChange={(e) => setColor(e.target.value)}
            />
          </label>
        ) : (
          <label>
            Mô tả
            <textarea
              value={description}
              maxLength={2000}
              disabled={busy}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
        )}
        {(validation || save.isError) && (
          <p className="error" role="alert">
            {validation || metadataError(save.error)}
          </p>
        )}
        <div className="metadata-actions">
          <button className="primary" disabled={busy}>
            {save.isPending
              ? "Đang lưu…"
              : editing
                ? "Lưu thay đổi"
                : tags
                  ? "Tạo tag"
                  : "Tạo bộ sưu tập"}
          </button>
          {editing && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                reset();
                save.reset();
              }}
            >
              Hủy
            </button>
          )}
        </div>
      </form>
      {query.isPending ? (
        <LibraryLoading />
      ) : query.isError ? (
        <LibraryError error={query.error} retry={() => void query.refetch()} />
      ) : (
        <ul className="metadata-list">
          {rows?.length ? (
            rows.map((row) => (
              <li className="card" key={row.id}>
                <div>
                  {tags ? (
                    <strong>
                      <span
                        className="tag-dot"
                        style={{
                          backgroundColor:
                            "color" in row
                              ? (row.color ?? "var(--primary)")
                              : undefined,
                        }}
                      />
                      {row.name}
                    </strong>
                  ) : (
                    <Link to={`/library/collections/${row.id}`}>
                      <strong>{row.name}</strong> ↗
                    </Link>
                  )}
                  {"description" in row && row.description && (
                    <p>{row.description}</p>
                  )}
                </div>
                <div className="metadata-actions">
                  <button
                    disabled={busy}
                    aria-label={`Chỉnh sửa ${row.name}`}
                    onClick={() => {
                      setEditing(row.id);
                      setName(row.name);
                      if ("color" in row) setColor(row.color ?? "#B83B36");
                      if ("description" in row) setDescription(row.description);
                      setValidation("");
                      save.reset();
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  >
                    Chỉnh sửa
                  </button>
                  <button
                    disabled={busy}
                    aria-label={`Xóa ${row.name}`}
                    onClick={() => {
                      setDeleting(row);
                      remove.reset();
                      dialog.current?.showModal();
                    }}
                  >
                    Xóa
                  </button>
                </div>
              </li>
            ))
          ) : (
            <li className="card">
              <h2>{tags ? "Chưa có tag" : "Chưa có bộ sưu tập"}</h2>
              <p>Tạo mới bằng biểu mẫu phía trên.</p>
            </li>
          )}
        </ul>
      )}
      <dialog
        ref={dialog}
        className="knowledge-delete-dialog"
        aria-labelledby="metadata-delete-heading"
        onCancel={(e) => {
          if (remove.isPending) e.preventDefault();
        }}
      >
        <h2 id="metadata-delete-heading">Xóa {label} này?</h2>
        <p>{deleting?.name}</p>
        <p>Các liên kết sẽ được gỡ. Kiến thức gốc vẫn được giữ nguyên.</p>
        {remove.isError && (
          <p className="error" role="alert">
            {metadataError(remove.error)}
          </p>
        )}
        <div className="metadata-actions">
          <button
            autoFocus
            disabled={remove.isPending}
            onClick={() => dialog.current?.close()}
          >
            Hủy
          </button>
          <button disabled={remove.isPending} onClick={() => remove.mutate()}>
            {remove.isPending ? "Đang xóa…" : "Xác nhận xóa"}
          </button>
        </div>
      </dialog>
    </>
  );
}
