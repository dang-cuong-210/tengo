import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import { useWorkspace } from "../../hooks/useWorkspace";
import type { Language } from "../../types/domain";
import { historyLimit, loadExamAnswers, loadExamHistory, percent, wholeExamTotal, reviewableWrongIds, type HistorySession } from "../../services/examHistory";
import { categories, formatDate } from "../library/catalog";
import { examMetadata } from "./examMetadata";
import "./practice.css";

const pageSize = 10;
export default function ExamHistory() {
  const { data } = useWorkspace();
  const [params, setParams] = useSearchParams();
  if (!data) return null;
  const languages = data.languages.filter(option => !option.is_archived);
  const language = languages.find(option => option.id === params.get("language")) ??
    languages.find(option => option.id === data.settings.active_language_id) ?? languages[0];
  return <div className="practice exam-history">
    <Link className="speaking-entry" to={language ? "/practice?language=" + encodeURIComponent(language.id) : "/practice"}><ArrowLeft size={18} aria-hidden="true" /> Luyện tập</Link>
    <header><h1>Lịch sử kiểm tra</h1><p className="practice-hint">Điểm số và kết quả các phiên đã hoàn thành.</p></header>
    {language ? <>
      <label>Ngôn ngữ<select aria-label="Ngôn ngữ lịch sử kiểm tra" value={language.id} onChange={event => setParams({ language: event.target.value }, { replace: true })}>
        {languages.map(option => <option value={option.id} key={option.id}>{option.name} · {option.native_name}</option>)}
      </select></label>
      <HistoryList key={data.profile.id + language.id} language={language} userId={data.profile.id} zone={data.settings.timezone} />
    </> : <Link to="/settings/languages">Thêm ngôn ngữ để luyện tập</Link>}
  </div>;
}
function dateTime(value: string, zone: string) {
  try {
    return new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: zone }).format(new Date(value));
  } catch {
    return formatDate(value, "UTC");
  }
}
function HistoryList({ language, userId, zone }: { language: Language; userId: string; zone: string }) {
  const [metadata] = useState(() => examMetadata(language));
  const [onlyExam, setOnlyExam] = useState(false);
  const [page, setPage] = useState(0);
  const [opened, setOpened] = useState<string>();
  const query = useQuery({
    queryKey: ["practice", userId, language.id, "exam-history"],
    queryFn: () => loadExamHistory(language.id, userId), retry: 1,
  });
  if (query.isPending) return <p role="status">Đang tải lịch sử…</p>;
  if (query.isError) return <div className="card">
    <p role="alert">Không thể tải lịch sử kiểm tra. Hãy thử lại.</p>
    <button type="button" onClick={() => void query.refetch()}>Thử lại</button>
  </div>;
  const { rows, count } = query.data;
  const exams = rows.filter(row => wholeExamTotal(row, metadata) !== undefined);
  const filtered = onlyExam ? exams : rows;
  const score = (row: HistorySession) => percent(row.correct_count, onlyExam ? wholeExamTotal(row, metadata)! : row.answer_count);
  const assessed = filtered.flatMap(row => {
    const value = score(row);
    return value === undefined ? [] : [{ row, value }];
  });
  const latest = assessed[0]?.value;
  const best = assessed.length ? Math.max(...assessed.map(item => item.value)) : undefined;
  const recent = assessed.slice(0, 8).reverse();
  const pages = Math.ceil(filtered.length / pageSize);
  const active = Math.min(page, Math.max(0, pages - 1));
  return <>
    <div className="practice-pair" aria-label="Loại phiên">
      <button type="button" aria-pressed={!onlyExam} onClick={() => { setOnlyExam(false); setPage(0); setOpened(undefined); }}>Tất cả phiên</button>
      <button type="button" aria-pressed={onlyExam} onClick={() => { setOnlyExam(true); setPage(0); setOpened(undefined); }}>Đề kiểm tra</button>
    </div>
    <p className="practice-hint">Đồng bộ lịch sử trắc nghiệm và kiểm tra. Các đề mới làm trên thiết bị này có điểm toàn đề; phiên cũ chỉ có tỷ lệ đúng trên câu đã trả lời.</p>
    {count > historyLimit && <p className="practice-hint">Đang hiển thị {historyLimit} phiên gần nhất trên {count} phiên.</p>}
    <section className="card history-overview" aria-label="Tổng quan kết quả">
      <div><small>{onlyExam ? "Đề đã nhận diện" : "Phiên đang xem"}</small><strong>{filtered.length}</strong></div>
      <div><small>Gần nhất</small><strong>{latest === undefined ? "—" : latest + "%"}</strong></div>
      <div><small>Cao nhất</small><strong>{best === undefined ? "—" : best + "%"}</strong></div>
    </section>
    {recent.length > 0 && <section className="card history-trend" aria-label="Tiến bộ gần đây">
      <h2>{onlyExam ? "Điểm toàn đề" : "Tỷ lệ đúng trên câu đã trả lời"}</h2>
      <p className="practice-hint">{recent.length} phiên gần nhất · Cũ đến mới</p>
      {recent.map(({row, value}) => <div className="history-bar" key={row.id}>
        <small>{formatDate(row.ended_at!, zone)}</small>
        <div className="history-track" aria-hidden="true"><div style={{ width: value + "%" }} /></div>
        <strong>{value}%</strong>
      </div>)}
    </section>}
    {!filtered.length ? <div className="card">
      <h2>{onlyExam ? "Chưa có đề kiểm tra trên thiết bị này" : "Chưa có phiên hoàn thành"}</h2>
      <Link to={"/practice?language=" + encodeURIComponent(language.id)}>Mở luyện tập</Link>
    </div> : <>
      <section className="history-list" aria-label="Các phiên đã hoàn thành">
        {filtered.slice(active * pageSize, (active + 1) * pageSize).map(row => {
          const total = wholeExamTotal(row, metadata);
          const accuracy = percent(row.correct_count, row.answer_count);
          const grade = total === undefined ? undefined : percent(row.correct_count, total);
          const open = opened === row.id;
          return <article className="card history-session" key={row.id}>
            <button className="history-disclosure" type="button" aria-expanded={open} onClick={() => setOpened(open ? undefined : row.id)}>
              <div><strong>{total === undefined ? "Trắc nghiệm / kiểm tra" : "Đề kiểm tra"}</strong><small>{dateTime(row.ended_at!, zone)}</small></div>
              <div className="history-score"><strong>{grade === undefined ? accuracy === undefined ? "—" : accuracy + "%" : grade + "%"}</strong><small>{row.correct_count}/{total ?? row.answer_count} câu đúng</small></div>
              <ChevronDown size={18} aria-hidden="true" />
            </button>
            {total !== undefined && row.answer_count < total && <small className="practice-hint">Bỏ trống {total - row.answer_count} câu</small>}
            {open && <HistoryDetail key={row.id} row={row} userId={userId} languageId={language.id} />}
          </article>;
        })}
      </section>
      {pages > 1 && <nav className="practice-pair" aria-label="Trang lịch sử">
        <button type="button" disabled={active === 0} onClick={() => { setPage(active - 1); setOpened(undefined); }}><ChevronLeft size={18} /> Trước</button>
        <button type="button" disabled={active + 1 >= pages} onClick={() => { setPage(active + 1); setOpened(undefined); }}>Tiếp <ChevronRight size={18} /></button>
        <small className="difficult-page">{active + 1} / {pages}</small>
      </nav>}
    </>}
  </>;
}
function HistoryDetail({ row, userId, languageId }: { row: HistorySession; userId: string; languageId: string }) {
  const [wrongOnly, setWrongOnly] = useState(false);
  const query = useQuery({
    queryKey: ["practice", userId, languageId, "exam-history", row.id],
    queryFn: () => loadExamAnswers(languageId, userId, row.id), retry: 1,
  });
  if (query.isPending) return <p role="status">Đang tải câu trả lời…</p>;
  if (query.isError) return <div><p role="alert">Không thể tải chi tiết.</p><button type="button" onClick={() => void query.refetch()}>Thử lại</button></div>;
  const answers = query.data;
  if (answers.length !== row.answer_count || answers.filter(answer => answer.is_correct).length !== row.correct_count)
    return <p role="alert">Chi tiết không khớp tổng kết. Hãy tải lại lịch sử.</p>;
  const visible = wrongOnly ? answers.filter(answer => !answer.is_correct) : answers;
  const wrong = new Set(answers.filter(answer => !answer.is_correct).map(answer => answer.knowledge_item_id)).size;
  const reviewable = reviewableWrongIds(answers).size;
  return <div className="history-detail">
    <p className="practice-hint">Kết quả từng câu đã trả lời · {Math.round(row.total_response_ms / 1000)} giây</p>
    {reviewable > 0 && <Link className="button primary history-retry" to={`/practice?language=${encodeURIComponent(languageId)}&retrySession=${encodeURIComponent(row.id)}&mode=manual`}><RotateCcw size={18} aria-hidden="true" /> Ôn lại {reviewable} mục sai</Link>}
    {wrong > reviewable && <small className="practice-hint">{wrong - reviewable} mục sai đã nhớ hoặc không còn trong thư viện, không đưa vào ôn.</small>}
    <label className="history-filter"><input type="checkbox" checked={wrongOnly} onChange={event => setWrongOnly(event.target.checked)} /> Chỉ câu sai</label>
    <div className="history-answers">
      {visible.map(answer => <div className="history-answer" key={answer.id}>
        <div><strong>{answer.title ?? "Mục không còn trong thư viện"}</strong>{answer.kind && <small>{categories[answer.kind].label}</small>}</div>
        <small className={answer.is_correct ? "history-correct" : "history-wrong"}>{answer.is_correct ? "Đúng" : "Sai"}</small>
      </div>)}
      {!visible.length && <p>{wrongOnly ? "Không có câu sai." : "Chưa có câu trả lời."}</p>}
    </div>
    <small className="practice-hint">Tiêu đề lấy từ thư viện hiện tại; hệ thống không lưu lựa chọn đáp án cũ.</small>
  </div>;
}
