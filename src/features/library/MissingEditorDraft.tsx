import { useState } from "react";
import {
  readKnowledgeDraft,
  removeKnowledgeDraft,
  draftFailureMessage,
} from "./draftStorage";
import { useLibraryContext } from "./LibraryLayout";
export function MissingEditorDraft({ id }: { id: string }) {
  const { userId, workspaceId } = useLibraryContext();
  const scope = { userId, workspaceId, itemId: id };
  const [entry, setEntry] = useState(() => readKnowledgeDraft(scope));
  if (!entry.exists) return null;
  return (
    <section
      className="editor-draft-panel card"
      aria-label="Bản nháp của kiến thức không còn truy cập được"
    >
      <h2>Bản nháp vẫn được giữ trên thiết bị</h2>
      <p>
        Bản server đã bị xóa hoặc không còn truy cập được. Bạn có thể sao chép
        nội dung bên dưới; ứng dụng không tự khôi phục, tạo mới hay ghi đè dữ
        liệu.
      </p>
      {entry.value && (
        <pre className="draft-recovery-text">
          {JSON.stringify(entry.value.draft, null, 2)}
        </pre>
      )}
      {entry.error && (
        <p className="error">{draftFailureMessage(entry.error)}</p>
      )}
      <button
        type="button"
        onClick={() => {
          if (
            !window.confirm(
              "Xóa bản nháp trên thiết bị? Thao tác này không thay đổi Supabase.",
            )
          )
            return;
          const result = removeKnowledgeDraft(scope);
          setEntry(
            result.error
              ? { ...entry, error: result.error }
              : { exists: false },
          );
        }}
      >
        Xóa bản nháp
      </button>
    </section>
  );
}
