import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { useWorkspace } from "../../hooks/useWorkspace";
import type { Language } from "../../types/domain";
import { difficultDays, loadDifficult } from "../../services/difficult";
import { categories, formatDate } from "../library/catalog";
import "./practice.css";

const pageSize = 25;
export default function DifficultPractice() {
  const { data } = useWorkspace();
  const [params, setParams] = useSearchParams();
  if (!data) return null;
  const languages = data.languages.filter(option => !option.is_archived);
  const language = languages.find(option => option.id === params.get("language")) ??
    languages.find(option => option.id === data.settings.active_language_id) ?? languages[0];
  return <div className="practice difficult-practice">
    <Link className="speaking-entry" to={language ? `/practice?language=${encodeURIComponent(language.id)}` : "/practice"}><ArrowLeft size={18} aria-hidden="true" /> Luyện tập</Link>
    <header><h1>Sổ từ khó</h1><p className="practice-hint">Các mục đã trả lời sai trong {difficultDays} ngày gần nhất.</p></header>
    {language ? <>
      <label>Ngôn ngữ<select aria-label="Ngôn ngữ sổ từ khó" value={language.id} onChange={event => setParams({ language: event.target.value }, { replace: true })}>
        {languages.map(option => <option value={option.id} key={option.id}>{option.name} · {option.native_name}</option>)}
      </select></label>
      <DifficultList key={data.profile.id + language.id} language={language} userId={data.profile.id}
        timezone={data.settings.timezone} activeWorkspace={data.settings.active_language_id === language.id} />
    </> : <Link to="/settings/languages">Thêm ngôn ngữ để luyện tập</Link>}
  </div>;
}
function DifficultList({ language, userId, timezone, activeWorkspace }: {
  language: Language; userId: string; timezone: string; activeWorkspace: boolean;
}) {
  const [minimum, setMinimum] = useState(1);
  const [page, setPage] = useState(0);
  const query = useQuery({
    queryKey: ["practice", userId, language.id, "difficult"],
    queryFn: () => loadDifficult(language.id, userId),
    retry: 1,
  });
  const entries = query.data ?? [];
  const repeated = entries.filter(entry => entry.misses >= 2).length;
  const filtered = entries.filter(entry => entry.misses >= minimum);
  const pages = Math.ceil(filtered.length / pageSize);
  const active = Math.min(page, Math.max(0, pages - 1));
  const visible = filtered.slice(active * pageSize, (active + 1) * pageSize);
  return <>
    <div className="practice-pair difficult-tabs" aria-label="Bộ lọc số lần sai">
      <button type="button" aria-pressed={minimum === 1} onClick={() => { setMinimum(1); setPage(0); }}>Tất cả</button>
      <button type="button" aria-pressed={minimum === 2} onClick={() => { setMinimum(2); setPage(0); }}>Sai từ 2 lần</button>
    </div>
    {query.isPending ? <p role="status">Đang tải sổ từ khó…</p> : query.isError ? <div className="card">
      <p role="alert">Không thể tải đầy đủ sổ từ khó. Hãy kiểm tra kết nối và thử lại.</p>
      <button type="button" onClick={() => void query.refetch()}>Thử lại</button>
    </div> : <>
      <div className="card difficult-summary">
        <div><small>Mục đã sai</small><strong>{entries.length}</strong></div>
        <div><small>Sai từ 2 lần</small><strong>{repeated}</strong></div>
      </div>
      <p className="practice-hint">Tính từ lỗi trong Flashcard và Trắc nghiệm; không gồm mục đã nhớ hoặc đã xóa.</p>
      {filtered.length > 0 ? <>
        <Link className="button primary difficult-review" to={`/practice?language=${encodeURIComponent(language.id)}&difficult=${minimum}&mode=manual`}>Ôn sổ từ khó <ArrowRight size={18} aria-hidden="true" /></Link>
        <div className="difficult-list" aria-label="Danh sách từ khó">
          {visible.map(entry => <article className="card difficult-row" key={entry.id}>
            <div className="difficult-item">
              <small>{categories[entry.kind].label}</small>
              <h2>{activeWorkspace ? <Link to={`/library/items/${entry.id}`}>{entry.title}</Link> : entry.title}</h2>
              <p className="practice-hint">FSRS {entry.fsrs} · Trắc nghiệm {entry.manual}</p>
              <small>Sai gần nhất {formatDate(entry.lastAt, timezone)}</small>
            </div>
            <div className="difficult-misses"><strong>{entry.misses}</strong><small>lần sai</small></div>
          </article>)}
        </div>
        {pages > 1 && <nav className="practice-pair" aria-label="Trang sổ từ khó">
          <button type="button" onClick={() => setPage(active - 1)} disabled={active === 0}><ChevronLeft size={18} /> Trước</button>
          <button type="button" onClick={() => setPage(active + 1)} disabled={active + 1 >= pages}>Tiếp <ChevronRight size={18} /></button>
          <small className="difficult-page">{active + 1} / {pages}</small>
        </nav>}
      </> : <div className="card">
        <h2>{minimum === 2 ? "Chưa có mục sai lặp lại" : "Chưa có mục trả lời sai"}</h2>
        <p className="practice-hint">Mục phù hợp sẽ tự xuất hiện sau khi luyện tập.</p>
        <Link to={`/practice?language=${encodeURIComponent(language.id)}`}>Mở luyện tập</Link>
      </div>}
    </>}
  </>;
}
