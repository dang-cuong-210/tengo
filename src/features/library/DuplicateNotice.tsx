import { Link } from "react-router-dom";
import type { KnowledgeItem } from "../../types/knowledge";
import { categories, reading, meaningPreview } from "./catalog";
export function DuplicateNotice({
  items,
  onEdit,
}: {
  items: KnowledgeItem[];
  onEdit: () => void;
}) {
  if (!items.length) return null;
  return (
    <section
      className="editor-duplicate card"
      aria-label="Kiến thức đã tồn tại"
    >
      <h2>Kiến thức đã tồn tại trong không gian này</h2>
      <p>
        Bản nhập của bạn vẫn được giữ. Không có dữ liệu nào bị ghi đè, hợp nhất
        hoặc xóa.
      </p>
      {items.map((item) => (
        <article key={item.id}>
          <small>{categories[item.kind].label}</small>
          <h3>{item.title}</h3>
          {reading(item) && <p>{reading(item)}</p>}
          <p>{meaningPreview(item)}</p>
          <Link to={`/library/items/${item.id}`}>Xem kiến thức đã có</Link>
        </article>
      ))}
      <button type="button" onClick={onEdit}>
        Quay lại chỉnh sửa bản nhập
      </button>
    </section>
  );
}
