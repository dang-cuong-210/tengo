import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { FileUp } from "lucide-react";
import { historyByteLimit } from "../../lib/validation/studyHistoryExport";
import { parseStudyHistoryRestore } from "../../lib/validation/studyHistoryRestore";
import { previewStudyHistoryRestore, type StudyHistoryRestorePreview } from "../../services/studyHistoryRestore";
import { useLibraryContext } from "./LibraryLayout";
import { LibraryBack } from "./LibraryUI";
import { categories } from "./catalog";

const matchLabels = {
  matched:"Trùng thông tin tham chiếu", changed:"Cần đối chiếu nội dung",
  missing:"Thiếu kiến thức", deleted:"Đã xóa trong bản sao",
};
export default function StudyHistoryRestore() {
  const {userId,workspaceId,language} = useLibraryContext();
  const alive = useRef(true), running = useRef(false);
  const [filename,setFilename] = useState("");
  const [pending,setPending] = useState(false);
  const [error,setError] = useState("");
  const [preview,setPreview] = useState<StudyHistoryRestorePreview|null>(null);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  async function inspect(file:File) {
    if (running.current) return;
    running.current = true;
    setPending(true);setError("");setPreview(null);setFilename(file.name);
    try {
      if(file.size>historyByteLimit)throw new Error("Tệp quá lớn (tối đa 20 MB).");
      const source = new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer());
      const document = parseStudyHistoryRestore(source,language.language_code);
      if (!alive.current) return;
      try {
        const result = await previewStudyHistoryRestore(workspaceId,userId,document,()=>alive.current);
        if(alive.current)setPreview(result);
      } catch (cause) {
        if(alive.current)setError(cause instanceof Error &&
          /^(Thư viện |Phiên đăng nhập )/.test(cause.message)
          ? cause.message : "Không thể đối chiếu với thư viện. Hãy kiểm tra kết nối rồi chọn lại tệp.");
      }
    } catch (cause) {
      if(alive.current)setError(cause instanceof Error && !(cause instanceof TypeError)
        ? cause.message : "Không đọc được tệp JSON UTF-8.");
    } finally {
      running.current = false;
      if(alive.current)setPending(false);
    }
  }
  const existingCount = preview ? Object.values(preview.existing).reduce((a,b)=>a+b,0) : 0;
  const fileCount = preview ? Object.values(preview.file).reduce((a,b)=>a+b,0) : 0;
  const issues = preview?.matches.filter(row=>row.status!=="matched") ?? [];
  return <>
    <LibraryBack to="/library/history-export"/>
    <header className="library-heading">
      <div>
        <p className="library-eyebrow">{language.native_name} / THƯ VIỆN</p>
        <h1>Kiểm tra bản sao FSRS</h1>
        <p>Đối chiếu lịch sử học với không gian {language.name} trước khi khôi phục.</p>
      </div>
    </header>
    <section className="card knowledge-export" aria-label="Kiểm tra bản sao lịch sử học">
      <div className="export-note">
        <p>Hiện chỉ kiểm tra tệp và điều kiện khôi phục. Không nhập, xóa hoặc ghi đè dữ liệu.</p>
        <p>Tệp được đọc ngay trên thiết bị, không tải lên máy chủ. Tối đa 20.000 bản ghi / 20 MB.</p>
      </div>
      <label className="restore-file">
        <span><FileUp size={18} aria-hidden="true"/> Chọn tệp lịch sử học JSON</span>
        <input type="file" accept=".json,application/json" aria-label="Chọn tệp lịch sử học JSON" disabled={pending}
          onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value="";if(file)void inspect(file);}}/>
      </label>
      {filename&&<p className="import-filename">{filename}</p>}
      {error&&<p role="alert" className="export-error">{error}</p>}
      {pending&&<p role="status">Đang kiểm tra tệp và đối chiếu thư viện…</p>}
      {preview&&<div className="history-restore-result" role="status" aria-live="polite">
        <strong>Đã kiểm tra tệp hợp lệ</strong>
        <dl className="history-export-counts">
          {([
            ["Thẻ ôn FSRS",preview.file.cards],["Lượt ôn FSRS",preview.file.logs],
            ["Phiên luyện tập",preview.file.sessions],["Câu trả lời",preview.file.answers],
          ] as const).map(([label,count])=><div key={label}><dt>{label}</dt><dd>{count.toLocaleString("vi-VN")}</dd></div>)}
        </dl>
        <h2>Đối chiếu kiến thức</h2>
        <dl className="history-export-counts">
          {Object.entries(preview.counts).map(([status,count])=><div key={status}>
            <dt>{matchLabels[status as keyof typeof matchLabels]}</dt><dd>{count.toLocaleString("vi-VN")}</dd>
          </div>)}
        </dl>
        {issues.length>0&&<>
          <ul className="restore-preview">{issues.slice(0,12).map(({item,status})=>
            <li key={item.ref}><strong>{item.title}</strong><span>{categories[item.kind].label} · {matchLabels[status]}</span></li>)}</ul>
          {issues.length>12&&<small>Và {issues.length-12} mục khác.</small>}
        </>}
        <h2>Điều kiện khôi phục</h2>
        <ul className="history-restore-checks">
          {existingCount>0?<li>Không gian học đang có {existingCount.toLocaleString("vi-VN")} bản ghi luyện tập. Không thể tự động ghi đè hoặc gộp lịch sử.</li>:
            <li>Chưa phát hiện lịch sử học trong không gian đích.</li>}
          {preview.counts.missing>0&&<li>Hãy <Link to="/library/restore">khôi phục kiến thức JSON</Link> trước, rồi kiểm tra lại.</li>}
          {preview.counts.changed>0&&<li>Thời điểm sửa hoặc tiêu đề khác bản sao. Cần kiểm tra nội dung trước khi liên kết lịch ôn.</li>}
          {preview.counts.deleted>0&&<li>Lịch sử có kiến thức đã xóa. Chưa thể tự động liên kết các mục này.</li>}
          {preview.algorithms.length>0&&<li>Có phiên bản thuật toán FSRS khác phiên bản hiện tại. Cần chuyển đổi trước khi nhập.</li>}
          {preview.openSessions>0&&<li>Bản sao chứa {preview.openSessions} phiên chưa kết thúc.</li>}
          {fileCount===0&&<li>Tệp chưa có dữ liệu học.</li>}
          {!existingCount&&!issues.length&&!preview.algorithms.length&&fileCount>0&&<li>Đã qua kiểm tra sơ bộ; máy chủ vẫn cần xác minh lại khi khôi phục thực sự.</li>}
        </ul>
        <p className="muted">Kết quả chỉ phản ánh thời điểm kiểm tra. Kiểm tra cấu trúc không xác thực được nguồn gốc hoặc phát hiện mọi chỉnh sửa trong tệp.</p>
      </div>}
    </section>
  </>;
}
