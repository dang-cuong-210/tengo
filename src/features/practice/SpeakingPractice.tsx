import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, ChevronLeft, ChevronRight, Maximize2, Minimize2 } from "lucide-react";
import { useWorkspace } from "../../hooks/useWorkspace";
import type { Language } from "../../types/domain";
import { speakingBatch, speakingPageSize, type SpeakingMode } from "../../services/speaking";
import { allPages } from "../../services/library";
import { tagService } from "../../services/tags";
import { collectionService } from "../../services/collections";
import { levelLabel } from "../library/levels";
import { type SpeakingCard, speakingCards } from "./speakingCards";
import { RecordingPanel } from "./RecordingPanel";
import { SpeakButton } from "../speech/SpeakButton";
import { swipeDirection, type SlideGesture } from "../library/slideNavigation";
import "./practice.css";

export default function SpeakingPractice() {
  const { data } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const [focused, setFocused] = useState(false);
  if (!data) return null;
  const languages = data.languages.filter(language => !language.is_archived);
  const language = languages.find(language => language.id === params.get("language"))
    ?? languages.find(language => language.id === data.settings.active_language_id) ?? languages[0];
  return <div className={`practice speaking-practice${focused ? " focused" : ""}`}>
    <Link to={language ? `/practice?language=${encodeURIComponent(language.id)}` : "/practice"} className="speaking-entry"><ArrowLeft size={18} /> Luyện tập</Link>
    <header className="speaking-heading">
      <div><h1>Luyện đọc & nói</h1>{!focused && <p className="practice-hint">Đọc thành tiếng, nghe mẫu và tự nghe lại để luyện phát âm.</p>}</div>
      {language && <button type="button" aria-pressed={focused} aria-label={focused ? "Tắt chế độ tập trung" : "Bật chế độ tập trung"} onClick={() => setFocused(!focused)}>
        {focused ? <Minimize2 size={17} aria-hidden="true" /> : <Maximize2 size={17} aria-hidden="true" />}
        {focused ? "Thoát" : "Tập trung"}
      </button>}
    </header>
    {language ? <>
      {!focused && <label>Ngôn ngữ<select aria-label="Ngôn ngữ" value={language.id} onChange={event => setParams({ language: event.target.value }, { replace: true })}>
        {languages.map(option => <option key={option.id} value={option.id}>{option.name} · {option.native_name}</option>)}
      </select></label>}
      <SpeakingWorkspace key={data.profile.id + language.id} userId={data.profile.id} language={language} focused={focused} />
    </> : <Link to="/settings/languages">Thêm ngôn ngữ để luyện tập</Link>}
  </div>;
}

function SpeakingWorkspace({ language, userId, focused }: { language: Language; userId: string; focused: boolean }) {
  const [mode, setMode] = useState<SpeakingMode>("words");
  const [favorites, setFavorites] = useState(false);
  const [memorized, setMemorized] = useState(false);
  const [level, setLevel] = useState("");
  const [topic, setTopic] = useState("");
  const [offset, setOffset] = useState(0);
  const [index, setIndex] = useState(0);
  const metadata = useQuery({
    queryKey: ["speaking", userId, language.id, "classifications"],
    queryFn: async () => {
      const [tags, topics] = await Promise.all([
        allPages(offset => tagService.list(language.id, { limit: 100, offset })),
        allPages(offset => collectionService.list(language.id, { limit: 100, offset })),
      ]);
      return { levels: tags.flatMap(tag => {
        const label = levelLabel(tag.name);
        return label ? [{ id: tag.id, label }] : [];
      }), topics };
    },
  });
  const levels = metadata.data?.levels ?? [];
  const topics = metadata.data?.topics ?? [];
  const query = useQuery({
    queryKey: ["speaking", userId, language.id, mode, favorites, memorized, level, topic, offset],
    queryFn: () => speakingBatch(language.id, mode, favorites, memorized, offset, {
      levelId: level || undefined, topicId: topic || undefined,
    }),
  });
  const cards = speakingCards(query.data?.items ?? [], mode);
  const active = Math.min(index, Math.max(0, cards.length - 1));
  const card = cards[active];
  function reset() { setOffset(0); setIndex(0); }
  const hasMore = query.data?.hasMore ?? false;
  function next() {
    if (active + 1 < cards.length) setIndex(active + 1);
    else if (hasMore) { setOffset(offset + speakingPageSize); setIndex(0); }
  }
  function previous() {
    if (active > 0) setIndex(active - 1);
    else if (offset > 0) { setOffset(Math.max(0, offset - speakingPageSize)); setIndex(Number.MAX_SAFE_INTEGER); }
  }
  return <>
    {focused && <p className="speaking-focus-summary">
      {[
        language.name, mode === "words" ? "Từ & cụm từ" : "Câu ví dụ",
        level ? levels.find(option => option.id === level)?.label ?? "Cấp độ đã chọn" : "",
        topic ? topics.find(option => option.id === topic)?.name ?? "Chủ đề đã chọn" : "",
        favorites ? "Yêu thích" : "", memorized ? "Gồm đã nhớ" : "",
      ].filter(Boolean).join(" · ")}
    </p>}
    <div className="speaking-settings" hidden={focused}>
    <div className="practice-pair" aria-label="Loại bài luyện">
      <button type="button" aria-pressed={mode === "words"} onClick={() => { setMode("words"); reset(); }}>Từ & cụm từ</button>
      <button type="button" aria-pressed={mode === "examples"} onClick={() => { setMode("examples"); reset(); }}>Câu ví dụ</button>
    </div>
    <div className="speaking-filters">
      <label><input type="checkbox" checked={favorites} onChange={event => { setFavorites(event.target.checked); reset(); }} /> Chỉ yêu thích</label>
      <label><input type="checkbox" checked={memorized} onChange={event => { setMemorized(event.target.checked); reset(); }} /> Gồm mục đã nhớ</label>
    </div>
    <section className="speaking-classification" aria-label="Lọc bài luyện theo phân loại">
      <div className="speaking-selects">
        <label>Cấp độ
          <select aria-label="Cấp độ" value={level} disabled={metadata.isPending || metadata.isError} onChange={event => { setLevel(event.target.value); reset(); }}>
            <option value="">Tất cả cấp độ</option>
            {level && !levels.some(option => option.id === level) && <option value={level}>Cấp độ không còn khả dụng</option>}
            {levels.map(option => <option value={option.id} key={option.id}>{option.label}</option>)}
          </select>
        </label>
        <label>Chủ đề
          <select aria-label="Chủ đề" value={topic} disabled={metadata.isPending || metadata.isError} onChange={event => { setTopic(event.target.value); reset(); }}>
            <option value="">Tất cả chủ đề</option>
            {topic && !topics.some(option => option.id === topic) && <option value={topic}>Chủ đề không còn khả dụng</option>}
            {topics.map(option => <option value={option.id} key={option.id}>{option.name}</option>)}
          </select>
        </label>
      </div>
      {metadata.isPending && <small className="practice-hint" role="status">Đang tải cấp độ và chủ đề…</small>}
      {metadata.isError && <div className="practice-row"><small role="alert">Chưa tải được cấp độ và chủ đề.</small><button type="button" onClick={() => void metadata.refetch()}>Thử lại bộ lọc</button></div>}
      {(level || topic) && <button type="button" onClick={() => { setLevel(""); setTopic(""); reset(); }}>Bỏ lọc cấp độ & chủ đề</button>}
    </section>
    </div>
    {query.isPending ? <p role="status">Đang tải bài luyện…</p> : query.isError ? <div className="card"><p role="alert">Không thể tải bài luyện. Vui lòng thử lại.</p><button onClick={() => void query.refetch()} type="button">Thử lại</button></div> : <>
      {card ? <>
        <div className="speaking-progress">
          <div className="practice-row"><small>Nhóm {Math.floor(offset / speakingPageSize) + 1}</small><strong aria-live="polite">{active + 1} / {cards.length}</strong></div>
          <progress aria-label="Tiến độ nhóm" value={active + 1} max={cards.length} />
        </div>
        <ReadingCard key={`${language.id}:${mode}:${favorites}:${memorized}:${level}:${topic}:${offset}:${card.id}`} card={card} languageCode={language.language_code} previous={previous} next={next} />
        <p className="practice-hint speaking-swipe-hint">Vuốt trái / phải trên thẻ để chuyển bài.</p>
      </> : <div className="card"><p>Nhóm này chưa có {mode === "examples" ? "câu ví dụ" : "từ hoặc cụm từ"} phù hợp.</p><Link to="/library">Mở thư viện</Link></div>}
      <nav className="practice-pair speaking-navigation" aria-label="Chuyển bài luyện">
        <button type="button" onClick={previous} disabled={active === 0 && offset === 0}><ChevronLeft size={18} /> Trước</button>
        <button type="button" onClick={next} disabled={active + 1 >= cards.length && !hasMore}>Tiếp <ChevronRight size={18} /></button>
      </nav>
    </>}
  </>;
}
function ReadingCard({ card, languageCode, previous, next }: { card: SpeakingCard; languageCode: string; previous: () => void; next: () => void }) {
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const gesture = useRef<SlideGesture | null>(null);
  return <section className="card speaking-card">
    <div className="speaking-text" tabIndex={0} role="group" aria-label="Thẻ đọc. Vuốt hoặc dùng phím mũi tên để chuyển bài." onKeyDown={event => {
      if (event.key === "ArrowLeft") { event.preventDefault(); previous(); }
      else if (event.key === "ArrowRight") { event.preventDefault(); next(); }
    }} onTouchStart={event => {
      const touch = event.touches[0];
      gesture.current = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY, time: Date.now(), id: touch.identifier } : null;
    }} onTouchCancel={() => { gesture.current = null; }} onTouchEnd={event => {
      const start = gesture.current;
      gesture.current = null;
      const touch = Array.from(event.changedTouches).find(value => value.identifier === start?.id);
      if (!start || !touch || event.touches.length) return;
      const direction = swipeDirection(start, touch.clientX, touch.clientY, Date.now());
      if (direction === 1) next();
      else if (direction === -1) previous();
    }}>
      {card.source && <small className="practice-hint">{card.source}</small>}
      <h2 lang={languageCode}>{card.text}</h2>
    </div>
    <SpeakButton text={card.text} languageCode={languageCode} label="Nghe mẫu" disabled={busy} />
    <button type="button" aria-expanded={revealed} onClick={() => setRevealed(!revealed)}>{revealed ? "Ẩn nghĩa & cách đọc" : "Xem nghĩa & cách đọc"}</button>
    {revealed && <div className="speaking-answer">
      {card.reading && <p>{card.reading}</p>}
      <p>{card.meaning || "Chưa có bản dịch trong thư viện."}</p>
    </div>}
    <RecordingPanel onBusyChange={setBusy} />
  </section>;
}
