import { LibraryFilters } from "./LibraryFilters";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Plus } from "lucide-react";
import { knowledgeKindSchema } from "../../lib/validation/knowledge";
import { categories } from "./catalog";
import { KnowledgeResults } from "./KnowledgeResults";
import { LibraryBack, LibraryEmpty } from "./LibraryUI";
export default function CategoryView() {
  const { kind } = useParams();
  const [params] = useSearchParams();
  const parsed = knowledgeKindSchema.safeParse(kind);
  if (kind !== "all" && !parsed.success)
    return (
      <>
        <LibraryBack />
        <LibraryEmpty
          title="Danh mục không tồn tại"
          text="Vui lòng quay lại thư viện để chọn danh mục."
        />
      </>
    );
  const exportParams = new URLSearchParams(params);
  if (parsed.success) exportParams.set("kind", parsed.data);
  return (
    <>
      <LibraryBack />
      <header className="library-heading">
        <div>
          <p className="library-eyebrow">THƯ VIỆN KIẾN THỨC</p>
          <h1>
            {parsed.success
              ? categories[parsed.data].label
              : "Tất cả kiến thức"}
          </h1>
          <p>Từng mảnh kiến thức, một hành trình dài.</p>
        </div>
        <Link
          className="button primary"
          to={
            parsed.success ? `/library/new?kind=${parsed.data}` : "/library/new"
          }
        >
          <Plus size={18} aria-hidden="true" />
          Thêm mới
        </Link>
      </header>
      <div className="metadata-actions">
        <Link className="button" to={{ pathname: "/library/export", search: exportParams.toString() }}>Xuất thư viện</Link>
        <Link className="button" to={parsed.success ? `/library/import?kind=${parsed.data}` : "/library/import"}>
          Nhập Excel/CSV
        </Link>
      </div>
      <LibraryFilters fixedKind={parsed.success} />
      <KnowledgeResults kind={parsed.success ? parsed.data : undefined} />
    </>
  );
}
