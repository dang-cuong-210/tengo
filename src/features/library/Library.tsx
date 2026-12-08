import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Plus, Search, FolderOpen, ArrowUpRight } from "lucide-react";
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
export default function Library() {
  const scope = useLibraryContext(),
    { userId, workspaceId, language, timezone } = scope;
  const [draft, setDraft] = useState(""),
    [search, setSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSearch(draft.trim()), 350);
    return () => clearTimeout(timer);
  }, [draft]);
  return (
    <>
      <header className="library-heading">
        <div>
          <p className="library-eyebrow">
            {language.native_name} / KHÔNG GIAN HỌC
          </p>
          <h1>Thư viện</h1>
          <p>Gìn giữ từng điều bạn học được.</p>
        </div>
        <div className="library-add">
          <button className="primary" disabled aria-describedby="editor-coming">
            <Plus size={18} aria-hidden="true" />
            Thêm mới
          </button>
          <small id="editor-coming">Sắp ra mắt</small>
        </div>
      </header>
      <form
        className="library-search"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          setSearch(draft.trim());
        }}
      >
        <Search size={20} aria-hidden="true" />
        <label className="sr-only" htmlFor="knowledge-search">
          Tìm kiếm kiến thức
        </label>
        <input
          id="knowledge-search"
          type="search"
          maxLength={200}
          placeholder="Tìm kiến thức, cách đọc, ý nghĩa…"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
      </form>
      {search ? (
        <KnowledgeResults search={search} />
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
  if (home.isPending) return <LibraryLoading />;
  if (home.isError)
    return (
      <LibraryError error={home.error} retry={() => void home.refetch()} />
    );
  const data = home.data;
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
            text="Kiến thức bạn lưu cho không gian này sẽ xuất hiện tại đây. Trình thêm kiến thức sẽ có trong giai đoạn tiếp theo."
          />
        )}
      </section>
    </>
  );
}
