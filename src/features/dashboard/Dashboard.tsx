import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  BookOpen,
  Sparkles,
  Library,
  Sprout,
} from "lucide-react";
import { useWorkspace } from "../../hooks/useWorkspace";
export function Dashboard() {
  const { data } = useWorkspace();
  if (!data) return null;
  const language = data.languages.find(
    (l) => l.id === data.settings.active_language_id && !l.is_archived,
  );
  const goals = data.goals.find((g) => g.language_id === language?.id);
  return (
    <>
      <div className="page-top">
        <span className="eyebrow">MỘT CHÚT MỖI NGÀY, MỘT THẾ GIỚI MỚI</span>
        <span className="phase-badge">Foundation · 01</span>
      </div>
      <header className="page-heading">
        <h1>
          Xin chào, {data.profile.display_name}{" "}
          <span className="greeting-dot">●</span>
        </h1>
        <p>Hôm nay, bạn muốn khám phá điều gì?</p>
      </header>
      <section className="journey-card">
        <div>
          <p className="eyebrow">KHÔNG GIAN ĐANG HỌC</p>
          <h2>{language ? language.name : "Hành trình bắt đầu từ đây."}</h2>
          <p>
            {language
              ? `${language.native_name} · ${language.proficiency_level || "Từng bước theo nhịp của bạn"}`
              : "Chọn một ngôn ngữ, mở ra một góc nhìn mới."}
          </p>
          <Link className="button light-button" to="/settings/languages">
            {language ? "Quản lý ngôn ngữ" : "Thêm ngôn ngữ"}
            <ArrowUpRight size={18} />
          </Link>
        </div>
        <div className="journey-art" aria-hidden="true">
          <div className="sun" />
          <span>
            天<br />語
          </span>
          <i />
        </div>
      </section>
      <div className="section-title">
        <h2>Nhịp học của bạn</h2>
        <Link to="/settings/languages">
          Điều chỉnh <ArrowUpRight size={16} />
        </Link>
      </div>
      {goals ? (
        <div className="goal-grid">
          <article className="card goal">
            <span className="eyebrow">KIẾN THỨC MỚI</span>
            <p>
              <strong>{goals.daily_new_items_goal}</strong> mục / ngày
            </p>
            <small>Mục tiêu đã thiết lập</small>
          </article>
          <article className="card goal">
            <span className="eyebrow">ÔN TẬP</span>
            <p>
              <strong>{goals.daily_review_goal}</strong> mục / ngày
            </p>
            <small>Mục tiêu đã thiết lập</small>
          </article>
          <article className="card goal">
            <span className="eyebrow">THỜI GIAN HỌC</span>
            <p>
              <strong>{goals.daily_study_minutes}</strong> phút / ngày
            </p>
            <small>Mỗi bước nhỏ đều có ý nghĩa</small>
          </article>
        </div>
      ) : (
        <div className="card empty-compact">
          Chưa có mục tiêu. Thêm workspace để thiết lập nhịp học của bạn.
        </div>
      )}
      <div className="overview-grid">
        <section className="card">
          <div className="card-title">
            <Library size={21} />
            <h2>Vườn kiến thức</h2>
          </div>
          <div className="empty-state">
            <Sprout size={36} />
            <h3>Mọi điều lớn đều từ một hạt mầm.</h3>
            <p>
              Mở Thư viện để tìm lại và khám phá những kiến thức trong không
              gian ngôn ngữ của bạn.
            </p>
            <Link to="/library">
              Khám phá Library <ArrowUpRight size={16} />
            </Link>
          </div>
        </section>
        <section className="card">
          <div className="card-title">
            <BookOpen size={21} />
            <h2>Góc ôn tập</h2>
          </div>
          <div className="empty-state">
            <span className="empty-symbol">復</span>
            <h3>Cho kiến thức thời gian đâm rễ.</h3>
            <p>
              Chưa có dữ liệu ôn tập. Tính năng luyện tập đang được phát triển.
            </p>
            <Link to="/practice">
              Đến Practice <ArrowUpRight size={16} />
            </Link>
          </div>
        </section>
      </div>
      <Link className="tutor-strip" to="/ai-tutor">
        <Sparkles size={24} />
        <div>
          <h3>Một người bạn trên hành trình ngôn ngữ</h3>
          <p>AI Tutor · Đang phát triển</p>
        </div>
        <ArrowUpRight size={22} />
      </Link>
      <footer className="page-footer">
        Beyond words. <span>Học theo nhịp của riêng bạn.</span>
      </footer>
    </>
  );
}
