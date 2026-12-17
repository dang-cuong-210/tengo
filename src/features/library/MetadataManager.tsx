import { levelName, levelLabel } from "./levels";
import { ClassificationPresets } from "./ClassificationPresets";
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
  type?: "tags" | "collections" | "topics" | "levels";
}) {
  const query = useLibraryMetadata(),
    scope = useLibraryContext(),
    cache = useQueryClient();
  const levels = type === "levels",
    topics = type === "topics",
    tags = type === "tags" || levels;
  const label = levels
    ? "cấp độ"
    : topics
      ? "chủ đề"
      : tags
        ? "tag"
        : "bộ sưu tập";
  const display = (value: string) =>
    levels ? (levelLabel(value) ?? value) : value;

  const [editing, setEditing] = useState<string | null>(null),
    [name, setName] = useState(""),
    [color, setColor] = useState("#B83B36"),
    [description, setDescription] = useState(""),
    [validation, setValidation] = useState("");
  const storedName = levels ? levelName(name) : name;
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
        const input = tagInputSchema.parse({ name: storedName, color });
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
  const rows = levels
    ? query.data?.tags.filter((row) => levelLabel(row.name))
    : tags
      ? query.data?.tags
      : query.data?.collections;
  return (
    <>
      <LibraryBack />
      <header className="library-heading">
        <div>
          <p className="library-eyebrow">SẮP XẾP ĐIỀU ĐÃ HỌC</p>
          <h1>
            {levels
              ? "Cấp độ"
              : topics
                ? "Chủ đề"
                : tags
                  ? "Tags"
                  : "Bộ sưu tập"}
          </h1>
          <p>Chỉ dành cho không gian {scope.language.name} hiện tại.</p>
        </div>
      </header>
      <form
        className="card metadata-form"
        aria-label={editing ? `Chỉnh sửa ${label}` : `Tạo ${label}`}
        onSubmit={(event) => {
          event.preventDefault();
          if (
            levels &&
            query.data?.tags.some(
              (row) =>
                row.id !== editing &&
                levelLabel(row.name)?.toLowerCase() ===
                  levelLabel(storedName)?.toLowerCase() &&
                storedName,
            )
          ) {
            setValidation("Cấp độ này đã tồn tại trong không gian hiện tại.");
            return;
          }
          const parsed = tags
            ? tagInputSchema.safeParse({ name: storedName, color })
            : collectionInputSchema.safeParse({ name, description });
          if (!parsed.success) {
            setValidation(
              levels
                ? "Nhập cấp độ hợp lệ, tối đa 73 ký tự cho tên tùy chỉnh."
                : tags
                  ? "Nhập tên tag từ 1 đến 80 ký tự và màu hợp lệ."
                  : "Nhập tên từ 1 đến 120 ký tự; mô tả tối đa 2.000 ký tự.",
            );
            return;
          }
          setValidation("");
          if (!busy) save.mutate();
        }}
      >
        {levels && (
          <p>
            Nhập N5, HSK 3, B2 hoặc tên riêng như Sơ cấp. Cấp độ được lưu dưới
            dạng tag.
          </p>
        )}
        {topics && <p>Chủ đề dùng chung danh sách với bộ sưu tập.</p>}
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
        {tags && !levels && name.trim() && (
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
                    {display(row.name)}
                  </li>
                ))}
            </ul>
          </div>
        )}
        {tags ? (
          <label>
            Màu {label}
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
          <button
            className="primary"
            disabled={busy || (levels && !query.isSuccess)}
          >
            {save.isPending
              ? "Đang lưu…"
              : editing
                ? "Lưu thay đổi"
                : `Tạo ${label}`}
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
      {(levels || topics) && query.isSuccess && (
        <ClassificationPresets
          type={levels ? "levels" : "topics"}
          languageCode={scope.language.language_code}
          workspaceId={scope.workspaceId}
          userId={scope.userId}
          existing={(levels ? query.data.tags : query.data.collections).map((row) => row.name)}
        />
      )}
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
                      {display(row.name)}
                    </strong>
                  ) : (
                    <Link to={`/library/collections/${row.id}`}>
                      <strong>{display(row.name)}</strong> ↗
                    </Link>
                  )}
                  {"description" in row && row.description && (
                    <p>{row.description}</p>
                  )}
                </div>
                <div className="metadata-actions">
                  {(levels || topics) && (
                    <Link
                      to={`/library?${levels ? "tag" : "collection"}=${row.id}`}
                    >
                      Lọc kiến thức
                    </Link>
                  )}
                  <button
                    disabled={busy}
                    aria-label={`Chỉnh sửa ${display(row.name)}`}
                    onClick={() => {
                      setEditing(row.id);
                      setName(display(row.name));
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
                    aria-label={`Xóa ${display(row.name)}`}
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
              <h2>Chưa có {label}</h2>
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
        <p>{deleting && display(deleting.name)}</p>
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
