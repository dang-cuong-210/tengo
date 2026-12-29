import { useState } from "react";
import { Download, Upload } from "lucide-react";
import type { Language } from "../../types/domain";
import { groupBackupMaxBytes, makeGroupBackup, prepareGroupRestore, restoreGroupBackup, type GroupRestorePlan } from "./groupBackup";
import { savedGroupName, type SavedGroup } from "./savedGroups";

function message(error: unknown) {
  switch (error instanceof Error ? error.message : "") {
    case "scope": return "Tệp thuộc tài khoản hoặc ngôn ngữ khác.";
    case "format": return "Tệp không đúng định dạng bản sao nhóm Tengo.";
    case "size": return "Tệp vượt giới hạn 3 MB.";
    case "capacity": return "Khôi phục sẽ vượt giới hạn 20 nhóm. Bỏ lưu một số nhóm cũ trước.";
    case "session": return "Hãy kết thúc phiên luyện đang dở trước khi khôi phục.";
    case "changed": return "Danh sách nhóm đã thay đổi. Hãy chọn tệp lại.";
    case "progress": return "Tiến độ chưa được lưu đầy đủ; chưa thể xuất bản sao.";
    default: return "Không thể xử lý bản sao. Kiểm tra kết nối hoặc bộ nhớ thiết bị và thử lại.";
  }
}

export function GroupBackupPanel({ language, hasGroups, onRestored }: {
  language: Language; hasGroups: boolean; onRestored: (groups: SavedGroup[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [plan, setPlan] = useState<GroupRestorePlan>();
  const [filename, setFilename] = useState("");
  function download() {
    setError(""); setNotice("");
    try {
      const backup = makeGroupBackup(language);
      const text = JSON.stringify(backup, null, 2);
      if (new TextEncoder().encode(text).byteLength > groupBackupMaxBytes) throw new Error("size");
      const url = URL.createObjectURL(new Blob([text], { type: "application/json;charset=utf-8" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "tengo-practice-groups-" + new Date().toISOString().slice(0, 10) + ".json";
      document.body.append(anchor);
      try { anchor.click(); } finally {
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      }
      setNotice("Đã tạo tệp sao lưu " + backup.groups.length + " nhóm.");
    } catch (cause) { setError(message(cause)); }
  }
  async function chooseFile(file: File) {
    setBusy(true); setError(""); setNotice(""); setPlan(undefined); setFilename(file.name);
    try {
      if (file.size > groupBackupMaxBytes) throw new Error("size");
      const next = await prepareGroupRestore(language, await file.text());
      setPlan(next);
    } catch (cause) { setError(message(cause)); }
    finally { setBusy(false); }
  }
  function restore() {
    if (!plan?.groups.length || busy) return;
    setError(""); setNotice("");
    try {
      const result = restoreGroupBackup(language, plan);
      const count = plan.groups.length;
      setPlan(undefined); setFilename("");
      setNotice("Đã khôi phục " + count + " nhóm. Các nhóm đang có được giữ nguyên.");
      onRestored(result.groups);
    } catch (cause) { setError(message(cause)); }
  }
  return <div className="group-backup-wrap">
    <button type="button" aria-expanded={open} onClick={() => { setOpen(value => !value); }}>
      <Download size={16} aria-hidden="true" /> Sao lưu và khôi phục nhóm
    </button>
    {open && <section className="group-backup-panel" aria-label="Sao lưu và khôi phục nhóm">
      <p className="practice-hint">Tệp chứa tên, nhãn, trạng thái ghim, mã mục và tiến độ của nhóm trong ngôn ngữ này. Dùng lại trên thiết bị khác với cùng tài khoản và ngôn ngữ. Không chứa nội dung từ vựng hay lịch FSRS.</p>
      <button type="button" disabled={!hasGroups || busy} onClick={download}>
        <Download size={17} aria-hidden="true" /> Xuất bản sao nhóm
      </button>
      <label className="group-backup-file">
        <span><Upload size={16} aria-hidden="true" /> Chọn tệp JSON để khôi phục</span>
        <input type="file" aria-label="Chọn tệp sao lưu nhóm" accept=".json,application/json" disabled={busy}
          onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void chooseFile(file);
          }} />
      </label>
      {busy && <p role="status">Đang kiểm tra tệp và các mục trong Thư viện…</p>}
      {filename && <small className="group-backup-filename">{filename}</small>}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {plan && <div className="group-backup-preview">
        <strong>Có thể khôi phục {plan.groups.length} nhóm</strong>
        {plan.existing > 0 && <p>Bỏ qua {plan.existing} nhóm đã tồn tại.</p>}
        {plan.unavailable > 0 && <p>Bỏ qua {plan.unavailable} mục không còn trong Thư viện.</p>}
        {plan.empty > 0 && <p>Bỏ qua {plan.empty} nhóm không còn mục nào khả dụng.</p>}
        {plan.groups.length > 0 && <ul>
          {plan.groups.map(group => <li key={group.groupId}>{savedGroupName({
            selection: { userId: plan.userId, workspaceId: plan.workspaceId, groupId: group.groupId, ids: group.ids },
            createdAt: group.createdAt, name: group.name,
          })} · {group.completed.length}/{group.ids.length} mục đã luyện{group.pinnedAt !== undefined ? " · Đã ghim" : ""}</li>)}
        </ul>}
        <div className="saved-group-editor-actions">
          <button type="button" className="primary" disabled={!plan.groups.length || busy} onClick={restore}>Xác nhận khôi phục</button>
          <button type="button" disabled={busy} onClick={() => { setPlan(undefined); setFilename(""); setError(""); }}>Hủy</button>
        </div>
      </div>}
    </section>}
  </div>;
}
