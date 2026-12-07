import { Link } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
export function FeaturePlaceholder({
  title,
  description,
  Icon,
}: {
  title: string;
  description: string;
  Icon: LucideIcon;
}) {
  return (
    <>
      <header className="page-heading">
        <p className="eyebrow">TENGO · BEYOND WORDS</p>
        <h1>{title}</h1>
        <p>{description}</p>
      </header>
      <section className="card placeholder">
        <span className="phase-badge">Đang phát triển</span>
        <Icon size={48} />
        <h2>Một không gian mới đang được chuẩn bị.</h2>
        <p>
          Tính năng này sẽ xuất hiện trong giai đoạn tiếp theo. Hiện chưa có dữ
          liệu học tập.
        </p>
        <Link className="button primary" to="/dashboard">
          Về Dashboard
        </Link>
      </section>
    </>
  );
}
