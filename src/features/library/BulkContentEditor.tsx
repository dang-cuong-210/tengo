import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import type { KnowledgeItem } from "../../types/knowledge";
import { saveContentBatch, type ContentOutcome } from "../../services/bulkContent";
import { useLibraryContext } from "./LibraryLayout";
import { categories } from "./catalog";
import { fieldLabels } from "./editorModel";
import {
  applicableField, changeDraft, contentFields, draftValue,
  prepareContentEdits, replaceDraftValues, type ContentDrafts, type ContentField,
} from "./bulkContentModel";

export function BulkContentEditor({ items, onClose }: {
  items: KnowledgeItem[];
  onClose: (saved: number) => void;
}) {
  const { userId, workspaceId, language } = useLibraryContext();
  const cache = useQueryClient();
  const mounted = useRef(true);
  const submitting = useRef(false);
  const [field, setField] = useState<ContentField>("meaning");
  const [drafts, setDrafts] = useState<ContentDrafts>({});
  const [find, setFind] = useState("");
  const [replacement, setReplacement] = useState("");
  const [problem, setProblem] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [outcomes, setOutcomes] = useState<ContentOutcome[] | null>(null);
  const preview = prepareContentEdits(items, drafts);
  const edits = preview.flatMap(row => row.edit ? [row.edit] : []);
  const eligible = items.filter(item => applicableField(item.kind, field));
  const matchCount = find ? eligible.filter(item => draftValue(item, field, drafts).includes(find)).length : 0;
  const saved = outcomes?.filter(row => row.status === "saved").length ?? 0;
  const dirty = preview.length > 0 && !outcomes;
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty]);
  const save = useMutation({
    mutationFn: () => saveContentBatch(workspaceId, edits, () => mounted.current),
    onSuccess: async (result) => {
      if (mounted.current) setOutcomes(result);
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["library", userId, workspaceId] }),
        cache.invalidateQueries({ queryKey: ["practice", userId, workspaceId] }),
        cache.invalidateQueries({ queryKey: ["statistics", userId, workspaceId] }),
      ]);
    },
    onError: () => {
      if (mounted.current) setProblem("Không thể bắt đầu cập nhật. Hãy kiểm tra lựa chọn và thử lại.");
    },
    onSettled: () => { submitting.current = false; },
  });
  const busy = save.isPending;
  function close() {
    const unsaved = dirty || (outcomes && saved !== outcomes.length);
    if (!unsaved || window.confirm("Đóng bảng? Nội dung chưa lưu trong bảng sẽ bị bỏ; các mục đã lưu không đổi."))
      onClose(saved);
  }
  function applyReplacement() {
    try {
      setDrafts(replaceDraftValues(items, drafts, field, find, replacement));
      setProblem("");
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Không thể thay thế.");
    }
  }

  return (
    <section className="card bulk-content" aria-label="Bảng chỉnh sửa nội dung">
      <header className="bulk-heading">
        <div>
          <h2>Chỉnh sửa nội dung hàng loạt</h2>
          <p>{items.length} mục · {language.name}</p>
        </div>
        <button type="button" disabled={busy} onClick={close}>Đóng bảng</button>
      </header>
      {problem && <p role="alert">{problem}</p>}
      {!confirming && !outcomes ? (
        <>
          <p>Chọn trường cần chỉnh. Đổi trường vẫn giữ các thay đổi chưa lưu trong bảng.</p>
          <label>
            Trường chỉnh sửa
            <select aria-label="Trường chỉnh sửa" value={field} disabled={busy} onChange={(event) => {
              const next = event.target.value as ContentField;
              setField(next);
              setFind("");
              setReplacement("");
              setProblem("");
            }}>
              {contentFields.filter(value => items.some(item => applicableField(item.kind, value))).map(value =>
                <option key={value} value={value}>{fieldLabels[value]}</option>
              )}
            </select>
          </label>
          <div className="bulk-replace">
            <h3>Tìm và thay thế</h3>
            <label>Tìm nội dung
              <input aria-label="Tìm nội dung" value={find} maxLength={1000} disabled={busy}
                onChange={event => setFind(event.target.value)} />
            </label>
            <label>Thay bằng
              <input aria-label="Thay bằng" value={replacement} maxLength={1000} disabled={busy}
                onChange={event => setReplacement(event.target.value)} />
            </label>
            <button type="button" disabled={busy || !find || find === replacement || !matchCount} onClick={applyReplacement}>
              Thay thế trong {matchCount} mục
            </button>
            <small>Thay thế khớp chính xác, phân biệt hoa/thường. Chưa lưu lên máy chủ.</small>
          </div>
          <p role="status">Đã sửa {preview.length} mục · {eligible.length} mục có trường này</p>
          <div className="bulk-content-rows">
            {eligible.map(item => (
              <label key={item.id} className="bulk-content-row">
                <span><strong>{item.title}</strong> <small>{categories[item.kind].label}</small></span>
                <textarea rows={field === "body" ? 5 : 2} maxLength={50000}
                  aria-label={fieldLabels[field] + ": " + item.title}
                  value={draftValue(item, field, drafts)} disabled={busy}
                  onChange={event => {
                    setDrafts(current => changeDraft(current, item, field, event.target.value));
                    setProblem("");
                  }} />
                {preview.find(row => row.id === item.id)?.issue && (
                  <small className="editor-field-error">{preview.find(row => row.id === item.id)?.issue}</small>
                )}
              </label>
            ))}
          </div>
          {eligible.length !== items.length && <small>Các loại kiến thức không có trường này được bỏ qua.</small>}
          {preview.some(row => row.issue) && (
            <div role="alert">
              <p>Có mục chưa hợp lệ. Hãy kiểm tra trước khi lưu.</p>
              <ul>{preview.filter(row => row.issue).map(row => <li key={row.id}>{row.title}: {row.issue}</li>)}</ul>
            </div>
          )}
          <div className="metadata-actions">
            <button type="button" disabled={!preview.length || busy} onClick={() => {
              if (window.confirm("Bỏ tất cả thay đổi chưa lưu trong bảng?")) { setDrafts({}); setProblem(""); }
            }}>Hoàn tác bản nháp</button>
            <button type="button" className="primary" disabled={!edits.length || edits.length !== preview.length || busy}
              onClick={() => { setProblem(""); setConfirming(true); }}>
              Xem trước {preview.length} mục
            </button>
          </div>
          <small>Bản nháp chỉ tồn tại trong bảng này, không tự lưu.</small>
        </>
      ) : (
        <>
          <h3>{outcomes ? "Kết quả cập nhật" : "Xem trước thay đổi"}</h3>
          {outcomes ? (
            <p role="status">Đã lưu {saved}/{outcomes.length} mục. {outcomes.length - saved} mục chưa xác nhận hoặc chưa gửi.</p>
          ) : (
            <p role="status">Sẽ cập nhật {edits.length} mục. Nếu một mục lỗi, các mục khác vẫn được xử lý riêng.</p>
          )}
          <ul className="bulk-content-preview">
            {preview.map(row => {
              const outcome = outcomes?.find(value => value.id === row.id);
              return (
                <li key={row.id}>
                  <strong>{row.title}</strong>
                  {row.changes.map(change => (
                    <div className="bulk-content-diff" key={change.field}>
                      <small>{fieldLabels[change.field]}</small>
                      <span className="bulk-before">{change.before || "(Trống)"}</span>
                      <span className="bulk-after">{change.after || "(Trống)"}</span>
                    </div>
                  ))}
                  {outcome && (
                    <p className={outcome.status === "saved" ? "bulk-notice" : "editor-field-error"}>
                      {outcome.status === "saved" ? "Đã lưu." : outcome.message}
                      {outcome.status !== "saved" && <> <Link to={"/library/items/" + row.id}>Mở mục để kiểm tra</Link></>}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          {outcomes ? (
            <button className="primary" type="button" disabled={busy} onClick={close}>Hoàn tất</button>
          ) : (
            <div className="metadata-actions">
              <button type="button" disabled={busy} onClick={() => setConfirming(false)}>Quay lại chỉnh sửa</button>
              <button type="button" className="primary" disabled={busy || !edits.length || edits.length !== preview.length}
                onClick={() => {
                  if (submitting.current) return;
                  submitting.current = true;
                  save.mutate();
                }}>{busy ? "Đang lưu…" : "Xác nhận lưu " + edits.length + " mục"}</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
