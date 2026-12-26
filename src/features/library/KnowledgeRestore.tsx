import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { FileUp } from "lucide-react";
import { exportByteLimit } from "../../lib/validation/knowledgeExport";
import { parseKnowledgeRestore } from "../../lib/validation/knowledgeRestore";
import { planKnowledgeRestore, previewKnowledgeRestore, runKnowledgeRestore, type RestorePlan, type RestorePreview } from "../../services/knowledgeRestore";
import { useLibraryContext } from "./LibraryLayout";
import { LibraryBack } from "./LibraryUI";
import { categories } from "./catalog";

export default function KnowledgeRestore() {
  const {userId,workspaceId,language}=useLibraryContext();
  const cache=useQueryClient(), alive=useRef(true), running=useRef(false);
  const [filename,setFilename]=useState("");
  const [preview,setPreview]=useState<RestorePreview|null>(null);
  const [plan,setPlan]=useState<RestorePlan|null>(null);
  const [busy,setBusy]=useState<"read"|"restore"|null>(null);
  const [completed,setCompleted]=useState(0);
  const [error,setError]=useState("");
  const unfinished=!!plan&&completed<plan.entries.length;
  useEffect(()=>{
    alive.current=true;
    return ()=>{alive.current=false;};
  },[]);
  useEffect(()=>{
    if(!unfinished)return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[unfinished]);
  async function loadFile(file:File) {
    if(running.current||unfinished)return;
    running.current=true;
    setBusy("read");setError("");setPreview(null);setPlan(null);setCompleted(0);setFilename(file.name);
    try {
      if(file.size>exportByteLimit)throw new Error("Tệp quá lớn (tối đa 10 MB).");
      const text=new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer());
      const document=parseKnowledgeRestore(text,language.language_code);
      if(!alive.current)return;
      try {
        const inspected=await previewKnowledgeRestore(workspaceId,userId,document,()=>alive.current);
        if(alive.current)setPreview(inspected);
      } catch { if(alive.current)setError("Chưa kiểm tra được mục trùng. Kiểm tra kết nối rồi chọn lại tệp."); }
    } catch(problem) {
      if(alive.current)setError(problem instanceof Error&&!(problem instanceof TypeError)?problem.message:"Không đọc được tệp JSON UTF-8.");
    } finally {
      running.current=false;
      if(alive.current)setBusy(null);
    }
  }
  async function restore() {
    if(!preview?.ready.length||running.current||(plan&&completed===plan.entries.length))return;
    running.current=true;
    setError("");setBusy("restore");
    const active=plan??planKnowledgeRestore(preview);
    setPlan(active);
    try {
      await runKnowledgeRestore(workspaceId,userId,active,completed,()=>alive.current,
        count=>{if(alive.current)setCompleted(count);});
    } catch {
      if(alive.current)setError("Khôi phục tạm dừng. Một phần của lô hiện tại có thể đã được tạo. Nhấn Tiếp tục khôi phục để kiểm tra và bổ sung các liên kết còn thiếu, không tạo trùng.");
    } finally {
      await Promise.allSettled([
        cache.invalidateQueries({queryKey:["library",userId,workspaceId]}),
        cache.invalidateQueries({queryKey:["practice",userId,workspaceId]}),
        cache.invalidateQueries({queryKey:["statistics",userId,workspaceId]}),
      ]);
      running.current=false;
      if(alive.current)setBusy(null);
    }
  }
  function abandon() {
    if(busy||!window.confirm("Dừng phiên khôi phục? Các mục đã tạo vẫn còn trong thư viện; một số mục có thể chưa đủ phân loại. Không thể tiếp tục phiên này sau khi dừng."))return;
    setPlan(null);setPreview(null);setCompleted(0);setFilename("");setError("");
  }
  const done=!!plan&&completed===plan.entries.length;
  return <>
    <LibraryBack/>
    <header className="library-heading">
      <div><p className="library-eyebrow">{language.native_name} / THƯ VIỆN</p>
        <h1>Khôi phục JSON</h1>
        <p>Nhập bản sao kiến thức vào không gian {language.name}.</p>
      </div>
    </header>
    <section className="card knowledge-export knowledge-restore" aria-label="Khôi phục bản sao">
      <label className="restore-file">
        <span><FileUp size={18} aria-hidden="true"/> Chọn tệp JSON Tengo</span>
        <input type="file" accept=".json,application/json" aria-label="Chọn tệp JSON Tengo"
          disabled={!!busy||unfinished}
          onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value="";if(file)void loadFile(file);}} />
      </label>
      {filename&&<p className="import-filename">{filename}</p>}
      <div className="export-note">
        <p>Chỉ nhập mục chưa có, giữ ví dụ, tags, cấp độ, vị trí chủ đề, yêu thích và đã nhớ. Tên phân loại đã có được dùng lại.</p>
        <p>Không ghi đè mục đã có, không khôi phục lịch sử FSRS, thùng rác hay ngày tạo/sửa cũ. Tối đa 3.000 mục / 10 MB.</p>
        <p>Khôi phục theo lô. Giữ màn hình này mở cho đến khi hoàn tất để có thể tiếp tục nếu kết nối bị gián đoạn.</p>
      </div>
      {busy==="read"&&<p role="status">Đang kiểm tra tệp và mục trùng…</p>}
      {preview&&<>
        <div className="restore-summary" aria-live="polite">
          <div><strong>{preview.total}</strong><small>Tổng số</small></div>
          <div><strong>{preview.ready.length}</strong><small>Mục mới</small></div>
          <div><strong>{preview.duplicate}</strong><small>Bỏ qua trùng</small></div>
        </div>
        {!plan&&preview.ready.length>0&&<>
          <h2>Xem trước</h2>
          <ul className="restore-preview">{preview.ready.slice(0,12).map((row,i)=>
            <li key={i}><strong>{row.input.title}</strong><span>{categories[row.input.kind].label}</span></li>)}</ul>
          {preview.ready.length>12&&<small>Và {preview.ready.length-12} mục mới khác.</small>}
        </>}
        {plan&&<div className="restore-progress" role="status">
          <strong>{completed} / {plan.entries.length} mục đã khôi phục đầy đủ</strong>
          <progress value={completed} max={plan.entries.length} aria-label="Tiến độ khôi phục"/>
          {done&&<p>Đã hoàn thành. Các mục trùng được bỏ qua.</p>}
        </div>}
        {!!preview.ready.length&&!done&&<div className="metadata-actions">
          <button type="button" className="primary" disabled={!!busy} onClick={()=>void restore()}>
            {busy==="restore"?"Đang khôi phục…":plan?"Tiếp tục khôi phục":"Khôi phục "+preview.ready.length+" mục"}
          </button>
          {unfinished&&<button type="button" disabled={!!busy} onClick={abandon}>Dừng phiên</button>}
        </div>}
        {!preview.ready.length&&<p>Không có mục mới để khôi phục.</p>}
        {done&&<Link className="button" to="/library">Về thư viện</Link>}
      </>}
      {error&&<p role="alert" className="export-error">{error}</p>}
    </section>
  </>;
}
