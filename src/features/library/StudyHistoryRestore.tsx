import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { FileUp } from "lucide-react";
import { historyByteLimit } from "../../lib/validation/studyHistoryExport";
import { parseStudyHistoryRestore, type StudyHistoryDocument } from "../../lib/validation/studyHistoryRestore";
import { commitStudyHistoryRestore, previewStudyHistoryRestore, restoreEligibility,
  type ExistingHistory, type StudyHistoryRestorePreview } from "../../services/studyHistoryRestore";
import { useLibraryContext } from "./LibraryLayout";
import { LibraryBack } from "./LibraryUI";
import { categories } from "./catalog";

const matchLabels = {
  matched:"Trùng thông tin tham chiếu", changed:"Cần đối chiếu nội dung",
  renamed:"Tiêu đề khác bản sao", missing:"Thiếu kiến thức", deleted:"Đã xóa trong bản sao",
};
export default function StudyHistoryRestore() {
  const {userId,workspaceId,language} = useLibraryContext();
  const cache=useQueryClient(),alive=useRef(true),running=useRef(false);
  const [filename,setFilename]=useState("");
  const [pending,setPending]=useState<"check"|"restore"|null>(null);
  const [error,setError]=useState("");
  const [preview,setPreview]=useState<StudyHistoryRestorePreview|null>(null);
  const [document,setDocument]=useState<StudyHistoryDocument|null>(null);
  const [eligibility,setEligibility]=useState<ReturnType<typeof restoreEligibility>|null>(null);
  const [confirmed,setConfirmed]=useState(false);
  const [acceptChanged,setAcceptChanged]=useState(false);
  const [done,setDone]=useState<ExistingHistory|null>(null);
  useEffect(()=>{
    alive.current=true;
    return ()=>{alive.current=false;};
  },[]);
  useEffect(()=>{
    if(pending!=="restore")return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[pending]);
  async function inspect(file:File) {
    if(running.current)return;
    running.current=true;
    setPending("check");setError("");setPreview(null);setDocument(null);setEligibility(null);setDone(null);
    setConfirmed(false);setAcceptChanged(false);setFilename(file.name);
    try {
      if(file.size>historyByteLimit)throw new Error("Tệp quá lớn (tối đa 20 MB).");
      const source=new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer());
      const parsed=parseStudyHistoryRestore(source,language.language_code);
      if(!alive.current)return;
      try {
        const result=await previewStudyHistoryRestore(workspaceId,userId,parsed,()=>alive.current);
        if(alive.current) {
          const eligible=restoreEligibility(workspaceId,parsed,result);
          setPreview(result);setEligibility(eligible);
          if(eligible.eligible)setDocument(parsed);
        }
      } catch(cause) {
        if(alive.current)setError(cause instanceof Error&&/^(Thư viện |Phiên đăng nhập )/.test(cause.message)
          ?cause.message:"Không thể đối chiếu với thư viện. Hãy kiểm tra kết nối rồi chọn lại tệp.");
      }
    } catch(cause) {
      if(alive.current)setError(cause instanceof Error&&!(cause instanceof TypeError)
        ?cause.message:"Không đọc được tệp JSON UTF-8.");
    } finally {
      running.current=false;
      if(alive.current)setPending(null);
    }
  }
  async function restore() {
    if(running.current||!document||!preview||!confirmed||(preview.counts.changed>0&&!acceptChanged))return;
    running.current=true;setPending("restore");setError("");
    try {
      const result=await commitStudyHistoryRestore(workspaceId,userId,document,preview,confirmed,acceptChanged);
      if(alive.current)setDone(result);
    } catch(cause) {
      if(alive.current)setError(cause instanceof Error?cause.message:
        "Chưa xác nhận được kết quả. Hãy chọn lại tệp để kiểm tra lịch sử.");
    } finally {
      // Even an interrupted connection could have committed atomically. Force
      // fresh queries and require a completely new preflight before retrying.
      await Promise.allSettled([
        cache.invalidateQueries({queryKey:["library",userId,workspaceId]}),
        cache.invalidateQueries({queryKey:["practice",userId,workspaceId]}),
        cache.invalidateQueries({queryKey:["statistics",userId,workspaceId]}),
      ]);
      running.current=false;
      if(alive.current){setPending(null);setDocument(null);setConfirmed(false);setAcceptChanged(false);}
    }
  }
  const existingCount=preview?Object.values(preview.existing).reduce((a,b)=>a+b,0):0;
  const fileCount=preview?Object.values(preview.file).reduce((a,b)=>a+b,0):0;
  const issues=preview?.matches.filter(row=>row.status!=="matched")??[];
  return <>
    <LibraryBack to="/library/history-export"/>
    <header className="library-heading">
      <div>
        <p className="library-eyebrow">{language.native_name} / THƯ VIỆN</p>
        <h1>Khôi phục lịch sử FSRS</h1>
        <p>Đối chiếu lịch sử học với không gian {language.name} trước khi khôi phục.</p>
      </div>
    </header>
    <section className="card knowledge-export" aria-label="Kiểm tra bản sao lịch sử học">
      <div className="export-note">
        <p>Chỉ khôi phục vào không gian chưa có lịch sử học; không xóa hoặc ghi đè dữ liệu. Hãy nhập kiến thức trước.</p>
        <p>Kiểm tra tệp tại thiết bị (20.000 bản ghi / 20 MB). Chỉ khi xác nhận, tệp mới được gửi tới máy chủ để khôi phục (1.000 bản ghi / 2 MB mỗi yêu cầu).</p>
      </div>
      <label className="restore-file">
        <span><FileUp size={18} aria-hidden="true"/> Chọn tệp lịch sử học JSON</span>
        <input type="file" accept=".json,application/json" aria-label="Chọn tệp lịch sử học JSON" disabled={!!pending}
          onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value="";if(file)void inspect(file);}}/>
      </label>
      {filename&&<p className="import-filename">{filename}</p>}
      {error&&<p role="alert" className="export-error">{error}</p>}
      {pending==="check"&&<p role="status">Đang kiểm tra tệp và đối chiếu thư viện…</p>}
      {pending==="restore"&&<p role="status">Đang khôi phục. Hãy giữ màn hình mở…</p>}
      {done&&<div className="history-restore-result" role="status">
        <strong>Đã khôi phục lịch sử học</strong>
        <p>{done.cards} thẻ ôn · {done.logs} lượt ôn · {done.sessions} phiên · {done.answers} câu trả lời.</p>
        <p>Không thay đổi kiến thức, mục tiêu học hay dữ liệu trong các không gian khác.</p>
        <Link to="/practice" className="button">Về luyện tập</Link>
      </div>}
      {preview&&!done&&<div className="history-restore-result" role="status" aria-live="polite">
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
          {preview.counts.renamed>0&&<li>Tiêu đề không khớp. Hãy đối chiếu và sửa đúng tiêu đề trước khi kiểm tra lại.</li>}
          {preview.counts.changed>0&&<li>Thời điểm sửa khác bản sao. Cần kiểm tra nội dung trước khi liên kết lịch ôn.</li>}
          {preview.counts.deleted>0&&<li>Lịch sử có kiến thức đã xóa. Chưa thể tự động liên kết các mục này.</li>}
          {preview.algorithms.length>0&&<li>Có phiên bản thuật toán FSRS khác phiên bản hiện tại. Cần chuyển đổi trước khi nhập.</li>}
          {preview.openSessions>0&&<li>Bản sao chứa {preview.openSessions} phiên chưa kết thúc. Hãy kết thúc phiên rồi sao lưu lại.</li>}
          {(eligibility?.tooMany||eligibility?.tooLarge)&&<li>Vượt giới hạn khôi phục 1.000 bản ghi / 2 MB. Hiện chưa hỗ trợ nhập bản sao lớn theo lô.</li>}
          {fileCount===0&&<li>Tệp chưa có dữ liệu học.</li>}
          {eligibility?.eligible&&<li>Đã qua kiểm tra sơ bộ; máy chủ vẫn cần xác minh lại khi khôi phục.</li>}
        </ul>
        <p className="muted">Bản sao v1 chưa có chữ ký xác thực nguồn gốc. Chỉ khôi phục tệp do bạn tạo và tin cậy.</p>
      </div>}
      {document&&preview&&eligibility?.eligible&&!done&&<fieldset className="history-restore-confirm" disabled={!!pending}>
        <legend>Xác nhận khôi phục</legend>
        <label><input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)}/>
          Đây là bản sao của tôi và tôi tin cậy nội dung tệp.</label>
        {preview.counts.changed>0&&<label><input type="checkbox" checked={acceptChanged} onChange={event=>setAcceptChanged(event.target.checked)}/>
          Tôi đã đối chiếu nội dung và đồng ý liên kết lịch ôn với {preview.counts.changed} mục đã sửa.</label>}
        <button type="button" className="button primary" onClick={()=>void restore()}
          disabled={!!pending||!confirmed||(preview.counts.changed>0&&!acceptChanged)}>
          Khôi phục lịch sử
        </button>
      </fieldset>}
    </section>
  </>;
}
