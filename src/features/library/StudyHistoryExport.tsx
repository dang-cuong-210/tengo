import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Download } from "lucide-react";
import { useWorkspace } from "../../hooks/useWorkspace";
import { makeStudyHistoryJson } from "../../lib/validation/studyHistoryExport";
import { loadStudyHistory } from "../../services/studyHistoryExport";
import { useLibraryContext } from "./LibraryLayout";
import { LibraryBack } from "./LibraryUI";
import { recordBackupRequest } from "./backupRequest";

export default function StudyHistoryExport() {
  const {userId, workspaceId, language, timezone} = useLibraryContext();
  const {data} = useWorkspace();
  const goals = data?.goals.find(goal => goal.language_id === workspaceId);
  const [prepared, setPrepared] = useState<ReturnType<typeof makeStudyHistoryJson> | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const alive = useRef(true);
  const running = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  async function prepare() {
    if (running.current) return;
    running.current = true;
    setPending(true);
    setPrepared(null);
    setError("");
    try {
      const rows = await loadStudyHistory(workspaceId, userId, () => alive.current);
      const file = makeStudyHistoryJson(rows, language, timezone, new Date().toISOString(), goals);
      if (alive.current) setPrepared(file);
    } catch (cause) {
      if (alive.current) setError(cause instanceof Error &&
        /^(Tối đa |Dữ liệu |Tệp vượt |Phiên đăng nhập )/.test(cause.message)
        ? cause.message : "Không thể chuẩn bị bản sao. Hãy kiểm tra kết nối và thử lại.");
    } finally {
      running.current = false;
      if (alive.current) setPending(false);
    }
  }
  function download() {
    if (!prepared || pending) return;
    try {
      const url = URL.createObjectURL(new Blob([prepared.text], {type: "application/json;charset=utf-8"}));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = prepared.filename;
      document.body.append(anchor);
      try {
        anchor.click();
        recordBackupRequest({userId, workspaceId}, "history");
      } finally {
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
    } catch { setError("Trình duyệt không thể tải tệp. Hãy thử lại."); }
  }
  return <>
    <LibraryBack to="/library/export" />
    <header className="library-heading">
      <div>
        <p className="library-eyebrow">{language.native_name} / THƯ VIỆN</p>
        <h1>Sao lưu lịch sử học</h1>
        <p>Lưu kết quả luyện tập và lịch ôn FSRS của {language.name}.</p>
      </div>
    </header>
    <section className="card knowledge-export" aria-label="Sao lưu lịch sử học">
      <div className="export-note">
        <p>Tệp JSON chứa thẻ ôn, trạng thái FSRS trước và sau mỗi lần ôn, phiên luyện tập, câu trả lời và tham chiếu kiến thức.</p>
        <p>Để sao lưu cả nội dung kiến thức, hãy <Link to="/library/export">xuất thư viện JSON</Link> riêng. <Link to="/library/history-restore">Khôi phục lịch sử học FSRS</Link> từ bản sao.</p>
        <p>Tối đa 20.000 bản ghi và 20 MB. Hãy tạm dừng luyện tập trên mọi thiết bị trong lúc chuẩn bị tệp. Giữ tệp ở nơi riêng tư.</p>
      </div>
      <div className="metadata-actions">
        <button type="button" className="button primary" onClick={() => void prepare()} disabled={pending}>
          {pending ? "Đang chuẩn bị…" : "Chuẩn bị tệp"}
        </button>
        {prepared && <button type="button" className="button" onClick={download} disabled={pending}>
          <Download size={18} aria-hidden="true" /> Tải tệp JSON
        </button>}
      </div>
      {error && <p role="alert" className="export-error">{error}</p>}
      <div role="status" aria-live="polite">
        {pending && <p>Đang đọc lịch sử học…</p>}
        {prepared && <>
          <strong>Bản sao đã sẵn sàng · {Math.ceil(prepared.bytes / 1024).toLocaleString("vi-VN")} KB</strong>
          <dl className="history-export-counts">
            {([
              ["Thẻ ôn FSRS", prepared.counts.cards],
              ["Lượt ôn FSRS", prepared.counts.logs],
              ["Phiên luyện tập", prepared.counts.sessions],
              ["Câu trả lời", prepared.counts.answers],
              ["Mục kiến thức liên quan", prepared.counts.knowledge],
            ] as const).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value.toLocaleString("vi-VN")}</dd></div>)}
          </dl>
          <p className="import-filename">{prepared.filename}</p>
        </>}
      </div>
    </section>
  </>;
}
