import { levelLabel } from "./levels";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { tagService } from "../../services/tags";
import { collectionService } from "../../services/collections";
import { knowledgeKinds } from "../../lib/validation/knowledge";
import { useLibraryContext } from "./LibraryLayout";
import { categories } from "./catalog";
import { readFilters } from "./filters";
import { LibraryError, LibraryLoading } from "./LibraryUI";
export async function everyPage<T>(fetch: (offset: number) => Promise<T[]>) {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 100) {
    const page = await fetch(offset);
    rows.push(...page);
    if (page.length < 100) return rows;
  }
}
export function useLibraryMetadata() {
  const { userId, workspaceId } = useLibraryContext();
  return useQuery({
    queryKey: ["library", userId, workspaceId, "metadata"],
    queryFn: async () => {
      const [tags, collections] = await Promise.all([
        everyPage((offset) =>
          tagService.list(workspaceId, { limit: 100, offset }),
        ),
        everyPage((offset) =>
          collectionService.list(workspaceId, { limit: 100, offset }),
        ),
      ]);
      return { tags, collections };
    },
  });
}
export function LibraryFilters({ fixedKind = false }: { fixedKind?: boolean }) {
  const [params, setParams] = useSearchParams(),
    filters = readFilters(params);
  const metadata = useLibraryMetadata();
  const [historyEpoch, setHistoryEpoch] = useState(0);
  const url = params.toString();
  const [selection, setSelection] = useState({ url, ids: filters.tagIds });
  if (selection.url !== url) setSelection({ url, ids: filters.tagIds });
  const [input, setInput] = useState({
    url: filters.search,
    draft: filters.search,
  });
  if (input.url !== filters.search)
    setInput({ url: filters.search, draft: filters.search });
  const activeCount =
    filters.tagIds.length +
    Number(!!filters.collectionId) +
    Number(!!filters.kind) +
    Number(!!filters.missingClassification);
  const draft = input.draft;
  const setDraft = (draft: string) => setInput({ url: filters.search, draft });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const composing = useRef(false);
  useEffect(() => {
    let frame = 0;
    const restore = () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer.current);
      const current = new URLSearchParams(window.location.search);
      const restored = readFilters(current);
      // A rapid Back can skip the intermediate router render entirely. Reset
      // local event feedback explicitly even when the rendered URL is unchanged.
      setSelection({ url: current.toString(), ids: restored.tagIds });
      setInput({ url: restored.search, draft: restored.search });
      // Browsers restore native checkbox properties after popstate dispatch.
      // Remount just the inputs on the next frame so URL state wins afterward.
      frame = requestAnimationFrame(() =>
        setHistoryEpoch((value) => value + 1),
      );
    };
    window.addEventListener("popstate", restore);
    return () => {
      window.removeEventListener("popstate", restore);
      cancelAnimationFrame(frame);
    };
  }, []);
  useEffect(() => {
    clearTimeout(timer.current);
    return () => clearTimeout(timer.current);
  }, [filters.search]);
  const update = (key: string, value: string) => {
    // History changes synchronously; router renders may be deferred. Read the
    // current address inside events so rapid controls never overwrite a filter
    // using a previous render's search params.
    const next = new URLSearchParams(window.location.search);
    next.delete(key);
    if (value) next.set(key, value);
    setParams(next);
  };
  return (
    <div className="library-filter-area">
      <form
        className="library-search"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          clearTimeout(timer.current);
          update("q", draft.trim());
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
          onCompositionStart={() => {
            composing.current = true;
            clearTimeout(timer.current);
          }}
          onCompositionEnd={(event) => {
            composing.current = false;
            const value = event.currentTarget.value;
            setDraft(value);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => update("q", value.trim()), 350);
          }}
          onChange={(event) => {
            const value = event.target.value;
            setDraft(value);
            clearTimeout(timer.current);
            if (!composing.current)
              timer.current = setTimeout(() => update("q", value.trim()), 350);
          }}
        />
      </form>
      {filters.missingClassification && (
        <div className="metadata-actions">
          <span>
            {filters.missingClassification === "level"
              ? "Chưa có cấp độ"
              : filters.missingClassification === "topic"
                ? "Chưa có chủ đề"
                : filters.missingClassification === "both"
                  ? "Thiếu cả hai"
                  : "Thiếu cấp độ hoặc chủ đề"}
          </span>
          <button type="button" onClick={() => update("missing", "")}>
            Bỏ lọc phân loại
          </button>
        </div>
      )}
      <details className="library-filter-panel card">
        <summary>
          Bộ lọc & sắp xếp{" "}
          {activeCount > 0 ? `(${activeCount})` : ""}
        </summary>
        <div className="library-filter-grid">
          {!fixedKind && (
            <label>
              Danh mục
              <select
                value={filters.kind ?? ""}
                onChange={(e) => update("kind", e.target.value)}
              >
                <option value="">Tất cả danh mục</option>
                {knowledgeKinds.map((kind) => (
                  <option key={kind} value={kind}>
                    {categories[kind].label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Tình trạng phân loại
            <select
              aria-label="Tình trạng phân loại"
              value={filters.missingClassification ?? ""}
              onChange={(e) => update("missing", e.target.value)}
            >
              <option value="">Tất cả</option>
              <option value="either">Thiếu cấp độ hoặc chủ đề</option>
              <option value="level">Chưa có cấp độ</option>
              <option value="topic">Chưa có chủ đề</option>
              <option value="both">Thiếu cả hai</option>
            </select>
          </label>
          <label>
            Sắp xếp
            <select
              value={filters.sort}
              onChange={(e) => update("sort", e.target.value)}
            >
              <option value="newest">Mới nhất</option>
              <option value="oldest">Cũ nhất</option>
              <option value="updated">Cập nhật gần đây</option>
            </select>
          </label>
          {metadata.isPending ? (
            <LibraryLoading />
          ) : metadata.isError ? (
            <LibraryError
              error={metadata.error}
              retry={() => void metadata.refetch()}
            />
          ) : (
            <>
              <label>
                Chủ đề · Bộ sưu tập
                <select
                  value={filters.collectionId ?? ""}
                  onChange={(e) => update("collection", e.target.value)}
                >
                  <option value="">Tất cả bộ sưu tập</option>
                  {metadata.data.collections.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name}
                    </option>
                  ))}
                </select>
              </label>
              <fieldset>
                <legend>Tags & cấp độ · khớp tất cả (tối đa 10)</legend>
                <div className="metadata-options">
                  {metadata.data.tags.length ? (
                    metadata.data.tags.map((tag) => (
                      <label key={tag.id}>
                        <input
                          key={historyEpoch}
                          type="checkbox"
                          checked={selection.ids.includes(tag.id)}
                          disabled={
                            selection.ids.length >= 10 &&
                            !selection.ids.includes(tag.id)
                          }
                          onChange={(e) => {
                            const next = new URLSearchParams(
                              window.location.search,
                            );
                            const currentIds = readFilters(next).tagIds;
                            next.delete("tag");
                            const ids = e.target.checked
                              ? [...currentIds, tag.id]
                              : currentIds.filter((id) => id !== tag.id);
                            setSelection({ url, ids });
                            ids.forEach((id) => next.append("tag", id));
                            setParams(next);
                          }}
                        />
                        <span
                          className="tag-dot"
                          style={{
                            backgroundColor: tag.color ?? "var(--primary)",
                          }}
                        />
                        {levelLabel(tag.name) && (
                          <small aria-hidden="true">Cấp độ</small>
                        )}
                        {levelLabel(tag.name) ?? tag.name}
                      </label>
                    ))
                  ) : (
                    <p>Chưa có tag trong không gian này.</p>
                  )}
                </div>
              </fieldset>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              clearTimeout(timer.current);
              setDraft("");
              setParams(filters.favorite ? { favorite: "1" } : filters.memorized ? { memorized: "1" } : {});
            }}
          >
            Xóa bộ lọc
          </button>
        </div>
      </details>
    </div>
  );
}
