import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  BookOpen,
  Layers,
  Clock3,
  CalendarClock,
  Flame,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { useWorkspace } from "../../hooks/useWorkspace";
import type { Workspace, Language } from "../../types/domain";
import { loadStatistics } from "../../services/statistics";
import { filteredIds } from "../../services/practiceIndex";
import { categories, workspaceKinds } from "../library/catalog";
import { levelLabel } from "../library/levels";
import {
  activity,
  duration,
  shift,
  shortDate,
  summarize,
  type Metrics,
  type Period,
} from "./metrics";
import "./statistics.css";

export default function Statistics() {
  const { data } = useWorkspace();
  return data ? (
    <Page
      key={data.profile.id + data.settings.active_language_id}
      workspace={data}
    />
  ) : null;
}
function Page({ workspace }: { workspace: Workspace }) {
  const languages = workspace.languages.filter((l) => !l.is_archived);
  const [id, setId] = useState(workspace.settings.active_language_id);
  const language = languages.find((l) => l.id === id) ?? languages[0];
  return (
    <div className="stats">
      <header className="stats-row">
        <div>
          <p className="eyebrow">TENGO · {workspace.settings.timezone}</p>
          <h1>Thống kê</h1>
        </div>
        {language && (
          <label>
            Ngôn ngữ thống kê
            <select value={language.id} onChange={(e) => setId(e.target.value)}>
              {languages.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} · {l.native_name}
                </option>
              ))}
            </select>
          </label>
        )}
      </header>
      {language ? (
        <Dashboard
          key={language.id}
          language={language}
          user={workspace.profile.id}
          zone={workspace.settings.timezone}
        />
      ) : (
        <Link to="/settings/languages">Chọn ngôn ngữ để xem thống kê</Link>
      )}
    </div>
  );
}
function Dashboard({
  language,
  user,
  zone,
}: {
  language: Language;
  user: string;
  zone: string;
}) {
  const [kind, setKind] = useState(""),
    [topic, setTopic] = useState(""),
    [level, setLevel] = useState("");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const id = language.id,
    key = ["statistics", user, id];
  const query = useQuery({
    queryKey: key,
    queryFn: () => loadStatistics(user, id),
    retry: 1,
  });
  const filtered = !!(topic || level);
  const links = useQuery({
    queryKey: [...key, topic, level],
    queryFn: () => filteredIds(id, topic, level),
    enabled: filtered,
    retry: 1,
  });
  const data = query.data;
  const stats = useMemo(
    () =>
      data && (!filtered || links.data)
        ? summarize(
            data,
            zone,
            Math.max(query.dataUpdatedAt, now),
            kind,
            filtered ? links.data : undefined,
          )
        : null,
    [data, filtered, links.data, zone, now, query.dataUpdatedAt, kind],
  );
  const refresh = () => {
    void query.refetch();
    if (filtered) void links.refetch();
  };
  const failed = query.isError || (filtered && links.isError);
  const counts = useMemo(() => {
    const values = {
      vocabulary: 0,
      grammar: 0,
      kanji: 0,
      hanzi: 0,
      phrase: 0,
      note: 0,
    };
    for (const row of data?.items ?? []) values[row.kind]++;
    return values;
  }, [data]);
  return (
    <>
      {data && (
        <section className="stats-filters" aria-label="Bộ lọc thống kê">
          <label>
            Danh mục
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="">Tất cả</option>
              {workspaceKinds(language.language_code, counts).map((k) => (
                <option key={k} value={k}>
                  {categories[k].label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Chủ đề
            <select value={topic} onChange={(e) => setTopic(e.target.value)}>
              <option value="">Tất cả</option>
              {data.topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Cấp độ
            <select value={level} onChange={(e) => setLevel(e.target.value)}>
              <option value="">Tất cả</option>
              {data.tags
                .filter((t) => levelLabel(t.name))
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {levelLabel(t.name)}
                  </option>
                ))}
            </select>
          </label>
          <button
            onClick={refresh}
            disabled={query.isFetching || links.isFetching}
            aria-label="Cập nhật thống kê"
          >
            <RefreshCw size={17} />
          </button>
        </section>
      )}
      {failed ? (
        <div className="card" role="alert">
          Không thể tải thống kê. <button onClick={refresh}>Thử lại</button>
        </div>
      ) : !stats ? (
        <p role="status">Đang tổng hợp dữ liệu…</p>
      ) : (
        <>
          {!stats.total && !stats.count && (
            <div className="card" role="status">
              {kind || filtered
                ? "Không có kiến thức khớp bộ lọc."
                : "Chưa có dữ liệu học tập."}{" "}
              <Link to="/library">Mở thư viện</Link>
            </div>
          )}
          <div className="stats-kpis">
            {[
              { title: "Kiến thức", value: stats.total, Icon: BookOpen },
              { title: "Thẻ đã học", value: stats.learned, Icon: Layers },
              { title: "Thẻ đến hạn", value: stats.due, Icon: CalendarClock },
              {
                title: "Thời gian học",
                value: duration(stats.ms),
                Icon: Clock3,
              },
            ].map(({ title, value, Icon }) => (
              <div key={title} className="card">
                <span>
                  <Icon size={17} />
                  {title}
                </span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <div className="stats-grid">
            <Activity stats={stats} />
            <Heatmap stats={stats} />
            <Memory stats={stats} />
            <Forecast stats={stats} />
          </div>
          <History
            key={[kind, topic, level].join(":")}
            stats={stats}
            zone={zone}
          />
          <details className="stats-notes">
            <summary>Cách tính số liệu</summary>
            <p>
              Mỗi chiều là một thẻ riêng. Chỉ tính thẻ đang hoạt động, đúng
              phiên bản nội dung và thuật toán. Thẻ đến hạn được tính trước giới
              hạn ôn mỗi ngày.
            </p>
            <p>
              Thời gian học là tổng thời gian trả lời. Lịch sử không lọc giữ cả
              câu trả lời cho mục đã xóa. Khi lọc, chỉ tính các câu thuộc kiến
              thức hiện còn khớp.
            </p>
            <p>
              FSRS tính Hard, Good và Easy là nhớ được. Xác suất nhớ là trung
              bình ước tính của FSRS-7 tại thời điểm xem. Mỗi kiến thức chỉ được
              xếp một lần, ưu tiên học lại, đang học, rồi ôn tập.
            </p>
            <p>
              Chuỗi ngày tính đến hôm nay hoặc hôm qua nếu hôm nay chưa học.
              Tuần bắt đầu vào thứ Hai. Mọi ngày dùng múi giờ trong cài đặt.
            </p>
          </details>
        </>
      )}
    </>
  );
}
function Activity({ stats }: { stats: Metrics }) {
  const [period, change] = useState<Period>("day");
  const bars = activity(stats.today, stats.days, period);
  const peak = Math.max(1, ...bars.map((b) => b.value));
  return (
    <section className="card">
      <div className="stats-row">
        <h2>Hoạt động</h2>
        <div className="stats-toggle">
          {(["day", "week", "month"] as const).map((p, i) => (
            <button
              key={p}
              aria-pressed={period === p}
              onClick={() => change(p)}
            >
              {["Ngày", "Tuần", "Tháng"][i]}
            </button>
          ))}
        </div>
      </div>
      <p>
        {bars.reduce((sum, b) => sum + b.value, 0)} lượt trả lời ·{" "}
        {period === "day"
          ? "7 ngày"
          : period === "week"
            ? "8 tuần, theo ngày đầu tuần"
            : "6 tháng"}
      </p>
      <div className="stats-bars">
        {bars.map((b) => (
          <div key={b.start}>
            <b>{b.value}</b>
            <i style={{ height: Math.max(2, (b.value / peak) * 100) }} />
            <span>{b.label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
function Heatmap({ stats }: { stats: Metrics }) {
  const [day, choose] = useState("");
  const selected = day || stats.today;
  return (
    <section className="card">
      <div className="stats-row">
        <h2>Lịch học</h2>
        <strong className="stats-streak">
          <Flame size={18} />
          {stats.streak} ngày liên tiếp
        </strong>
      </div>
      <p>12 tuần gần đây · Màu càng đậm, số lượt học càng cao</p>
      <div className="stats-calendar">
        <div>
          {["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        <div className="stats-heat">
          {stats.heatmap.map(({ day: d, value }) => (
            <button
              key={d}
              disabled={d > stats.today}
              aria-label={d + " · " + value + " lượt trả lời"}
              aria-pressed={d === selected}
              data-tone={
                value >= 20
                  ? 4
                  : value >= 10
                    ? 3
                    : value >= 5
                      ? 2
                      : value
                        ? 1
                        : 0
              }
              onClick={() => choose(d)}
            />
          ))}
        </div>
      </div>
      <p aria-live="polite">
        {shortDate(selected)} · {stats.days.get(selected) ?? 0} lượt trả lời
      </p>
    </section>
  );
}
function Memory({ stats: s }: { stats: Metrics }) {
  return (
    <section className="card">
      <h2>Ghi nhớ</h2>
      <div className="stats-scores">
        {[s.count ? s.correct / s.count : null, s.recall].map((v, i) => (
          <div key={i}>
            <strong>{v === null ? "—" : Math.round(v * 100) + "%"}</strong>
            <span>{i ? "Ước tính nhớ FSRS" : "Trả lời đúng"}</span>
            <small>
              {i ? s.samples + " thẻ" : s.correct + " / " + s.count + " câu"}
            </small>
          </div>
        ))}
      </div>
      <h3>Trạng thái kiến thức</h3>
      <div className="stats-strip">
        {s.distribution.map((n, i) => (
          <i key={i} style={{ flex: n }} />
        ))}
      </div>
      <ul className="stats-legend">
        {["Chưa có lịch ôn hoạt động", "Đang học", "Ôn tập", "Học lại"].map(
          (label, i) => (
            <li key={label}>
              <span>{label}</span>
              <b>{s.distribution[i]}</b>
            </li>
          ),
        )}
      </ul>
    </section>
  );
}
function Forecast({ stats: s }: { stats: Metrics }) {
  const [length, set] = useState(7);
  const sum = (n: number) => s.forecast.slice(0, n).reduce((a, b) => a + b, 0);
  const [day, choose] = useState(0);
  const max = Math.max(1, ...s.forecast.slice(0, length));
  return (
    <section className="card">
      <h2>Lịch ôn dự kiến</h2>
      <p>
        Tính từ bây giờ, gồm hôm nay. Chưa tính thẻ đã đến hạn hoặc các lần học
        lại phát sinh.
      </p>
      <div className="stats-horizons">
        {[7, 30].map((n) => (
          <button
            key={n}
            aria-pressed={n === length}
            onClick={() => {
              set(n);
              choose(0);
            }}
          >
            {n} ngày<strong>{sum(n)} thẻ</strong>
          </button>
        ))}
      </div>
      <div className="stats-future">
        {s.forecast.slice(0, length).map((n, i) => (
          <button
            key={i}
            aria-pressed={day === i}
            onClick={() => choose(i)}
            aria-label={shift(s.today, i) + " · " + n + " thẻ"}
          >
            <i style={{ height: Math.max(3, (n / max) * 82) }} />
          </button>
        ))}
      </div>
      <div className="stats-row">
        <small>{shortDate(s.today)}</small>
        <small>{shortDate(shift(s.today, length - 1))}</small>
      </div>
      <div className="stats-row stats-step">
        <button
          aria-label="Ngày trước"
          disabled={!day}
          onClick={() => choose(day - 1)}
        >
          <ChevronLeft size={18} />
        </button>
        <span aria-live="polite">
          {shortDate(shift(s.today, day))} · {s.forecast[day]} thẻ
        </span>
        <button
          aria-label="Ngày tiếp theo"
          disabled={day === length - 1}
          onClick={() => choose(day + 1)}
        >
          <ChevronRight size={18} />
        </button>
      </div>
    </section>
  );
}
function History({ stats, zone }: { stats: Metrics; zone: string }) {
  const [page, setPage] = useState(0);
  const pages = Math.ceil(stats.history.length / 6);
  const current = Math.max(0, Math.min(page, pages - 1));
  const format = new Intl.DateTimeFormat("vi-VN", {
    timeZone: zone,
    dateStyle: "short",
    timeStyle: "short",
  });
  return (
    <section className="card">
      <div className="stats-row">
        <h2>Lịch sử luyện tập</h2>
        <span>{stats.history.length} phiên</span>
      </div>
      {!pages ? (
        <p>Chưa có phiên luyện tập.</p>
      ) : (
        <ul>
          {stats.history.slice(current * 6, current * 6 + 6).map((s) => (
            <li key={s.id} className="stats-session">
              <div>
                <b>{s.mode === "fsrs" ? "Flashcard" : "Trắc nghiệm"}</b>
                <p>{format.format(new Date(s.started_at))}</p>
              </div>
              <div>
                <b>
                  {s.correct} / {s.count} đúng
                </b>
                <p>
                  {duration(s.ms)} · {s.ended_at ? "Đã kết thúc" : "Đang dở"}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <div className="stats-row">
          <button
            aria-label="Trang trước"
            disabled={!current}
            onClick={() => setPage(current - 1)}
          >
            <ChevronLeft />
          </button>
          {current + 1} / {pages}
          <button
            aria-label="Trang sau"
            disabled={current + 1 >= pages}
            onClick={() => setPage(current + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      )}
    </section>
  );
}
