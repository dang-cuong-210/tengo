import { levelLabel } from "./levels";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Plus,
  FolderOpen,
  ArrowUpRight,
  CheckCircle2,
  Star,
  Layers,
} from "lucide-react";
import { libraryService } from "../../services/library";
import { useLibraryContext } from "./LibraryLayout";
import { categories, workspaceKinds } from "./catalog";
import { KnowledgeResults } from "./KnowledgeResults";
import {
  KnowledgeList,
  LibraryLoading,
  LibraryError,
  LibraryEmpty,
} from "./LibraryUI";
import { LibraryFilters, useLibraryMetadata } from "./LibraryFilters";
import { readFilters } from "./filters";
import { SlideResumeCard } from "./SlideResumeCard";
export default function Library() {
  const scope = useLibraryContext(),
    { userId, workspaceId, language, timezone } = scope;
  const [params] = useSearchParams();
  const filters = readFilters(params);
  const showResults = !!(filters.search || filters.kind || filters.tagIds.length ||
    filters.collectionId || filters.missingClassification || filters.sort !== "newest" ||
    filters.memorized || filters.favorite);
  return (
    <>
      <header className="library-heading">
        <div>
          <p className="library-eyebrow">
            {language.native_name} / KHÔNG GIAN HỌC
          </p>
          <h1>
            {filters.favorite
              ? "Yêu thích"
              : filters.memorized
                ? "Đã nhớ"
                : "Thư viện"}
          </h1>
          <p>
            {filters.favorite
              ? "Các mục đã lưu để ôn tập riêng."
              : filters.memorized
                ? "Kiến thức đã nhớ. Nhấn Học lại để đưa về thư viện."
                : "Gìn giữ từng điều bạn học được."}
          </p>
        </div>
        <div className="library-add">
          <Link className="button primary" to="/library/new">
            <Plus size={18} aria-hidden="true" />
            Thêm mới
          </Link>
        </div>
      </header>
      <div className="metadata-actions">
        <Link className="button" to={{ pathname: "/library/export", search: params.toString() }}>Xuất thư viện</Link>
        {!filters.favorite && !filters.memorized && (
          <>
            <Link className="button" to="/library/import">
              Nhập Excel/CSV
            </Link>
            <Link className="button" to="/library/category/all">
              Chỉnh sửa hàng loạt
            </Link>
            <Link className="button" to="/library?missing=either">
              Chưa phân loại
            </Link>
          </>
        )}
        {(filters.memorized || filters.favorite) && (
          <Link className="button" to="/library">
            Về thư viện
          </Link>
        )}
        {!filters.favorite && (
          <Link className="button" to="/library?favorite=1">
            <Star size={17} aria-hidden="true" /> Yêu thích
          </Link>
        )}
        {!filters.memorized && (
          <Link className="button" to="/library?memorized=1">
            <CheckCircle2 size={17} aria-hidden="true" /> Đã nhớ
          </Link>
        )}
        {filters.favorite && (
          <Link className="button primary" to="/practice?favorite=1">
            <Layers size={17} aria-hidden="true" /> Ôn yêu thích
          </Link>
        )}
      </div>
      {!showResults && <SlideResumeCard key={userId + ":" + workspaceId} />}
      <LibraryFilters />
      {showResults ? (
        <KnowledgeResults />
      ) : (
        <LibraryHome
          userId={userId}
          workspaceId={workspaceId}
          languageCode={language.language_code}
          languageName={language.name}
          timezone={timezone}
        />
      )}
    </>
  );
}
function LibraryHome({
  userId,
  workspaceId,
  languageCode,
  languageName,
  timezone,
}: {
  userId: string;
  workspaceId: string;
  languageCode: string;
  languageName: string;
  timezone: string;
}) {
  const home = useQuery({
    queryKey: ["library", userId, workspaceId, "home"],
    queryFn: () => libraryService.home(workspaceId),
    staleTime: 15000,
  });
  const metadata = useLibraryMetadata();
  if (home.isPending) return <LibraryLoading />;
  if (home.isError)
    return (
      <LibraryError error={home.error} retry={() => void home.refetch()} />
    );
  const data = home.data;
  const levels =
    metadata.data?.tags.filter((tag) => levelLabel(tag.name)) ?? [];
  return (
    <>
      <section aria-labelledby="categories-heading">
        <div className="library-section-heading">
          <h2 id="categories-heading">Không gian {languageName}</h2>
          <span>{data.total} kiến thức</span>
        </div>
        <div className="library-category-grid">
          <Link
            className="library-category library-all"
            to="/library/category/all"
          >
            <span className="category-glyph" aria-hidden="true">
              学
            </span>
            <span className="category-count">{data.total}</span>
            <h3>Tất cả kiến thức</h3>
            <p>Những điều đã lưu giữ</p>
            <ArrowUpRight size={17} aria-hidden="true" />
          </Link>
          {workspaceKinds(languageCode, data.counts).map((kind) => {
            const meta = categories[kind];
            return (
              <Link
                className={`library-category tone-${meta.tone}`}
                to={`/library/category/${kind}`}
                key={kind}
              >
                <meta.Icon size={22} aria-hidden="true" />
                <span className="category-count">{data.counts[kind]}</span>
                <h3>{meta.label}</h3>
                <p>{meta.subtitle}</p>
                <ArrowUpRight size={17} aria-hidden="true" />
              </Link>
            );
          })}
        </div>
      </section>
      <section aria-labelledby="topics-heading">
        <div className="library-section-heading">
          <h2 id="topics-heading">Chủ đề</h2>
          <Link to="/library/topics">Quản lý chủ đề</Link>
        </div>
        {metadata.isPending ? (
          <LibraryLoading />
        ) : metadata.isError ? (
          <LibraryError
            error={metadata.error}
            retry={() => void metadata.refetch()}
          />
        ) : (
          <div className="topic-grid">
            {!metadata.data.collections.length && (
              <p>Chưa có chủ đề. Tạo chủ đề để nhóm kiến thức.</p>
            )}
            {metadata.data.collections.map((topic) => (
              <Link
                key={topic.id}
                className="card topic-tile"
                to={`/library?collection=${topic.id}`}
              >
                <FolderOpen size={22} aria-hidden="true" />
                <h3>{topic.name}</h3>
                {topic.description && <p>{topic.description}</p>}
              </Link>
            ))}
          </div>
        )}
      </section>
      <section aria-labelledby="levels-heading">
        <div className="library-section-heading">
          <h2 id="levels-heading">Cấp độ</h2>
          <Link to="/library/levels">Quản lý cấp độ</Link>
        </div>
        {metadata.isSuccess && !levels.length && (
          <p>Chưa có cấp độ. Thêm N5, HSK 3, B2 hoặc cấp độ riêng.</p>
        )}
        <div className="metadata-actions">
          {levels.map((tag) => (
            <Link
              className="button level-chip"
              key={tag.id}
              to={`/library?tag=${encodeURIComponent(tag.id)}`}
            >
              <span
                className="tag-dot"
                style={{ backgroundColor: tag.color ?? "var(--primary)" }}
              />
              {levelLabel(tag.name)}
            </Link>
          ))}
        </div>
      </section>
      <Link className="library-collection-entry card" to="/library/collections">
        <span className="collection-icon">
          <FolderOpen size={25} aria-hidden="true" />
        </span>
        <span>
          <strong>Bộ sưu tập</strong>
          <small>{data.collectionCount} bộ sưu tập trong không gian này</small>
        </span>
        <ArrowUpRight size={20} aria-hidden="true" />
      </Link>
      <Link className="button" to="/library/tags">
        Quản lý tags
      </Link>
      <section aria-labelledby="recent-heading">
        <div className="library-section-heading">
          <h2 id="recent-heading">Mới thêm gần đây</h2>
          {data.recent.length > 0 && (
            <Link to="/library/category/all">
              Xem tất cả <span aria-hidden="true">↗</span>
            </Link>
          )}
        </div>
        {data.recent.length ? (
          <KnowledgeList
            items={data.recent}
            languageCode={languageCode}
            timezone={timezone}
          />
        ) : (
          <LibraryEmpty
            title="Một thư viện đang chờ được viết"
            text="Kiến thức bạn lưu cho không gian này sẽ xuất hiện tại đây. Bắt đầu với nút Thêm mới."
          />
        )}
      </section>
    </>
  );
}
