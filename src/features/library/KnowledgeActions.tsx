import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, Trash2, CheckCircle2, RotateCcw } from "lucide-react";
import type { KnowledgeItem } from "../../types/knowledge";
import { knowledgeService } from "../../services/knowledge";
import { useLibraryContext } from "./LibraryLayout";
import { knowledgeWriteError } from "./editorModel";
export function KnowledgeActions({ item }: { item: KnowledgeItem }) {
  const { userId, workspaceId } = useLibraryContext(),
    cache = useQueryClient(),
    navigate = useNavigate(),
    dialog = useRef<HTMLDialogElement>(null),
    mounted = useRef(true);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const remove = useMutation({
    mutationFn: async () => {
      if (!mounted.current) throw { code: "editor_scope_changed" };
      return knowledgeService.softDelete(workspaceId, item.id);
    },
    onSuccess: () => {
      for (const view of ["editor", "detail"])
        cache.removeQueries({
          queryKey: ["library", userId, workspaceId, view, item.id],
          exact: true,
        });
      void cache.invalidateQueries({
        queryKey: ["library", userId, workspaceId],
      });
      if (mounted.current) {
        dialog.current?.close();
        navigate(`/library/category/${item.kind}`, { replace: true });
      }
    },
    onError: (failure) => {
      if (mounted.current) setError(failure);
    },
  });
  const memorize = useMutation({
    mutationFn: () => knowledgeService.setMemorized(workspaceId, item.id, !item.memorized_at),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ["library", userId, workspaceId] });
      void cache.invalidateQueries({ queryKey: ["practice", userId, workspaceId] });
    },
  });
  return (
    <div className="knowledge-actions">
      <button type="button" disabled={memorize.isPending} onClick={() => memorize.mutate()}>
        {item.memorized_at ? <RotateCcw size={16} /> : <CheckCircle2 size={16} />}
        {memorize.isPending ? "Đang lưu…" : item.memorized_at ? "Học lại" : "Đã nhớ"}
      </button>
      {memorize.isError && <p role="alert">Không thể cập nhật trạng thái. Vui lòng thử lại.</p>}
      <Link className="button" to={`/library/items/${item.id}/edit`}>
        <Pencil size={16} aria-hidden="true" />
        Chỉnh sửa
      </Link>
      <button
        className="editor-delete"
        type="button"
        onClick={() => {
          setError(null);
          dialog.current?.showModal();
        }}
      >
        <Trash2 size={16} aria-hidden="true" />
        Xóa
      </button>
      <dialog
        className="knowledge-delete-dialog"
        ref={dialog}
        aria-labelledby="delete-knowledge-title"
        aria-describedby="delete-knowledge-description"
        onCancel={(event) => {
          if (remove.isPending) event.preventDefault();
        }}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!remove.isPending) remove.mutate();
          }}
          aria-busy={remove.isPending}
        >
          <span className="delete-icon">
            <Trash2 size={25} aria-hidden="true" />
          </span>
          <h2 id="delete-knowledge-title">Xóa kiến thức này?</h2>
          <p className="delete-item-title">{item.title}</p>
          <p id="delete-knowledge-description">
            Kiến thức sẽ được xóa khỏi thư viện hiện tại. Các liên kết tags và
            bộ sưu tập cũng sẽ được gỡ. Thao tác này không xóa vĩnh viễn dữ
            liệu.
          </p>
          {!!error && (
            <p className="error" role="alert">
              {knowledgeWriteError(error)}
            </p>
          )}
          <div className="delete-dialog-actions">
            <button
              type="button"
              autoFocus
              disabled={remove.isPending}
              onClick={() => dialog.current?.close()}
            >
              Hủy
            </button>
            <button
              className="editor-delete-confirm"
              type="submit"
              disabled={remove.isPending}
            >
              {remove.isPending ? "Đang xóa…" : "Xác nhận xóa"}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
