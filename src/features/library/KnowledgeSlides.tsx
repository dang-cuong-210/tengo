import { useEffect, useId, useRef, useState, type ReactNode, type TouchEvent } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { libraryService } from "../../services/library";
import { useLibraryContext } from "./LibraryLayout";
import { readFilters } from "./filters";
import { reading } from "./catalog";
import { saveSlideResume } from "./slideResume";
import { collectionResultQuery, knowledgeResultQuery } from "./resultQueries";
import { adjacentId, slideIds, slideSource, slideWindow, slideSearchKey, swipeDirection, type SlideGesture } from "./slideNavigation";

const emptyFilters = readFilters(new URLSearchParams());

export function KnowledgeSlides({itemId, children}: {itemId: string; children: ReactNode}) {
  const location = useLocation();
  const source = slideSource(location.state?.libraryReturn);
  if (!source) return <>{children}</>;
  return <SlideViewer key={itemId} itemId={itemId} source={source}>{children}</SlideViewer>;
}

function SlideViewer({itemId, children, source}: {
  itemId: string; children: ReactNode; source: NonNullable<ReturnType<typeof slideSource>>;
}) {
  const scope = useLibraryContext(), {userId, workspaceId} = scope;
  const location = useLocation(), navigate = useNavigate(), cache = useQueryClient();
  const itemsQuery = useInfiniteQuery({
    ...knowledgeResultQuery(scope, source.type === "items" ? source.kind : undefined,
      source.type === "items" ? source.filters : emptyFilters).options,
    enabled: source.type === "items", staleTime: 15000,
  });
  const collectionQuery = useInfiniteQuery({
    ...collectionResultQuery(scope, source.type === "collection" ? source.id : ""),
    enabled: source.type === "collection", staleTime: 15000,
  });
  const query = source.type === "items" ? itemsQuery : collectionQuery;
  const rows = source.type === "items"
    ? itemsQuery.data?.pages.flat() ?? []
    : collectionQuery.data?.pages.flatMap(page => page.items) ?? [];
  const itemsById = new Map(rows.map(item => [item.id, item] as const));
  const ids = [...itemsById.keys()];
  const oldIds = slideIds(location.state?.librarySlideIds);
  const index = ids.indexOf(itemId);
  const resumeWindow = index >= 0 ? slideWindow(ids, itemId).join(",") : "";
  const canRemember = source.type === "collection" || !source.filters.memorized;
  const locatingResume = location.state?.librarySlideResume === true && index < 0 && query.hasNextPage;
  const prev = locatingResume ? undefined : adjacentId(ids, itemId, -1, oldIds);
  const next = locatingResume ? undefined : adjacentId(ids, itemId, 1, oldIds);
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState("");
  const [jumpOpen, setJumpOpen] = useState(false);
  const [jumpSearch, setJumpSearch] = useState("");
  const [jumpNotice, setJumpNotice] = useState("");
  const searchTerm = slideSearchKey(jumpSearch);
  const jumpOptions = jumpOpen ? [...itemsById.values()].map((item, position) => ({ item, position }))
    .filter(({ item }) => !searchTerm || [item.title, item.meaning, reading(item)]
      .some(value => slideSearchKey(value).includes(searchTerm)))
    .map(({ item, position }) => ({ id: item.id, position, title: item.title })) : [];
  const jumpValue = jumpOptions.some(option => option.id === itemId) ? itemId : "";
  const jumpId = useId();
  const running = useRef(false), mounted = useRef(true), gesture = useRef<SlideGesture | null>(null);
  const direction = location.state?.librarySlideDirection === "next" ? "next"
    : location.state?.librarySlideDirection === "previous" ? "previous" : "";
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    if (canRemember && resumeWindow)
      saveSlideResume({ userId, workspaceId }, itemId, source.returnTo, resumeWindow.split(","));
  }, [canRemember, resumeWindow, userId, workspaceId, itemId, source.returnTo]);
  // Preload only the next visible detail, not the whole library. Previous
  // cards are already in the query cache after a swipe.
  useEffect(() => {
    if (!next) return;
    void cache.prefetchQuery({
      queryKey: ["library", userId, workspaceId, "detail", next],
      queryFn: () => libraryService.detail(workspaceId, next),
      staleTime: 15000,
    });
  }, [cache, next, userId, workspaceId]);

  function open(id: string, step: -1 | 1, sequence: string[]) {
    if (!mounted.current) return;
    navigate("/library/items/" + id, {
      replace: true,
      state: {
        libraryReturn: source.returnTo,
        librarySlideIds: slideWindow(sequence, id),
        librarySlideDirection: step === 1 ? "next" : "previous",
      },
    });
    window.scrollTo({top: 0, behavior: "auto"});
  }
  function jumpTo(id: string) {
    const target = ids.indexOf(id);
    if (running.current || !mounted.current || index < 0 || target < 0 || target === index) return;
    running.current = true;
    setJumpOpen(false);
    open(id, target > index ? 1 : -1, ids);
  }
  async function nextPage() {
    if (source.type === "items") {
      const result = await itemsQuery.fetchNextPage();
      if (result.isError) throw new Error("Load page failed");
      return { sequence: [...new Set((result.data?.pages.flat() ?? []).map(item => item.id))], more: !!result.hasNextPage };
    }
    const result = await collectionQuery.fetchNextPage();
    if (result.isError) throw new Error("Load page failed");
    return { sequence: [...new Set((result.data?.pages.flatMap(page => page.items) ?? []).map(item => item.id))], more: !!result.hasNextPage };
  }
  async function loadJumpMore() {
    if (running.current || !mounted.current || !jumpOpen || !query.hasNextPage) return;
    running.current = true;
    setBusy(true);
    setJumpNotice("");
    const known = new Set(ids);
    try {
      let more: boolean = true;
      // Usually one page is enough; skip a few empty collection pages when
      // they contain only removed or memorized entries.
      for (let attempt = 0; attempt < 4 && more; attempt++) {
        if (!mounted.current) return;
        const page = await nextPage();
        if (!mounted.current) return;
        more = page.more;
        if (page.sequence.some(id => !known.has(id))) return;
      }
      if (mounted.current) setJumpNotice(more ? "Chưa có mục mới. Nhấn tải thêm để tiếp tục." : "Đã đến cuối danh sách.");
    } catch {
      if (mounted.current) setJumpNotice("Chưa tải được mục mới. Hãy thử lại.");
    } finally {
      if (mounted.current) { running.current = false; setBusy(false); }
    }
  }
  // After a full reload only the first result page is cached. Find a saved
  // item farther down in small, explicit batches, instead of fetching everything.
  async function locateCurrent() {
    if (running.current || !mounted.current || index >= 0 || !query.hasNextPage) return;
    running.current = true;
    setBusy(true);
    setNotice("");
    try {
      let more: boolean = true;
      for (let attempt = 0; attempt < 8 && more; attempt++) {
        if (!mounted.current) return;
        const page = await nextPage();
        if (!mounted.current) return;
        if (page.sequence.includes(itemId)) return;
        more = page.more;
      }
      if (mounted.current) setNotice(more ? "Chưa tìm thấy vị trí ở các trang vừa tải. Nhấn tìm tiếp." : "Mục này không còn trong bộ lọc hiện tại.");
    } catch {
      if (mounted.current) setNotice("Chưa tìm được vị trí. Hãy kiểm tra kết nối và thử lại.");
    } finally {
      if (mounted.current) { running.current = false; setBusy(false); }
    }
  }
  async function move(step: -1 | 1) {
    if (running.current || !mounted.current) return;
    const neighbor = step === 1 ? next : prev;
    if (neighbor) {
      setJumpOpen(false);
      running.current = true;
      open(neighbor, step, ids);
      return;
    }
    if (step === -1 || !query.hasNextPage || index < 0) return;
    setJumpOpen(false);
    running.current = true;
    setBusy(true);
    setNotice("");
    try {
      // Collection pages can contain only memorized/removed links. Limit one
      // gesture to a few requests; another swipe can resume if more remain.
      let more: boolean = true, sequence = ids;
      for (let attempt = 0; attempt < 8 && more; attempt++) {
        if (!mounted.current) return;
        const page = await nextPage();
        sequence = page.sequence;
        more = page.more;
        if (!mounted.current) return;
        const target = adjacentId(sequence, itemId, 1, oldIds);
        if (target) { open(target, 1, sequence); return; }
      }
      if (mounted.current) setNotice(more ? "Chưa có mục tiếp theo ở các trang vừa tải. Vuốt lần nữa để tiếp tục." : "Bạn đã đến cuối danh sách.");
    } catch {
      if (mounted.current) setNotice("Chưa tải được từ tiếp theo. Hãy thử lại.");
    } finally {
      if (mounted.current) { running.current = false; setBusy(false); }
    }
  }
  function touchStart(event: TouchEvent<HTMLDivElement>) {
    gesture.current = null;
    if (running.current || event.touches.length !== 1) return;
    if (event.target instanceof Element && event.target.closest("button,a,input,textarea,select,label,summary,[role=button],[contenteditable=true]")) return;
    const touch = event.touches[0];
    // Keep iOS edge swipe (browser history) and pinch gestures native.
    if (touch.clientX < 24 || touch.clientX > window.innerWidth - 24) return;
    gesture.current = { x: touch.clientX, y: touch.clientY, time: Date.now(), id: touch.identifier };
  }
  function touchMove(event: TouchEvent<HTMLDivElement>) {
    const start = gesture.current;
    if (!start) return;
    if (event.touches.length !== 1 || event.touches[0].identifier !== start.id) { gesture.current = null; return; }
    const touch = event.touches[0], dx = Math.abs(touch.clientX - start.x), dy = Math.abs(touch.clientY - start.y);
    if (dy > 16 && dy > dx * 1.2) start.cancelled = true;
  }
  function touchEnd(event: TouchEvent<HTMLDivElement>) {
    const start = gesture.current;
    gesture.current = null;
    if (!start || event.touches.length || window.getSelection()?.toString()) return;
    const touch = Array.from(event.changedTouches).find(t => t.identifier === start.id);
    if (!touch) return;
    const step = swipeDirection(start, touch.clientX, touch.clientY, Date.now());
    if (step) void move(step);
  }

  return <div className="knowledge-slide-viewer">
    <nav className="knowledge-slide-nav" aria-label="Chuyển kiến thức">
      <button type="button" onClick={() => void move(-1)} aria-label="Mục trước" disabled={busy || !prev}>
        <ChevronLeft size={21} aria-hidden="true" /><span>Trước</span>
      </button>
      <div className="knowledge-slide-position" aria-live="polite">
        {query.isPending ? <span>Đang tải danh sách…</span> : index >= 0 ? (ids.length > 1 || query.hasNextPage) ? (
          <button type="button" className="knowledge-slide-jump" aria-label="Chọn nhanh mục"
            aria-expanded={jumpOpen} aria-controls={jumpOpen ? jumpId : undefined} disabled={busy}
            onClick={() => { setJumpOpen(value => !value); setJumpSearch(""); setJumpNotice(""); }}>
            <strong>{index + 1} / {ids.length}{query.hasNextPage ? "+" : ""}<ChevronDown size={14} aria-hidden="true" /></strong>
            <small>Vuốt trái / phải</small>
          </button>
        ) : <>
          <strong>{index + 1} / {ids.length}{query.hasNextPage ? "+" : ""}</strong>
          <small>Vuốt trái / phải</small>
        </> : <small>{query.isError ? "Chưa tải được danh sách" : query.hasNextPage ? "Chưa tải đến vị trí này" : "Ngoài bộ lọc hiện tại"}</small>}
      </div>
      <button type="button" onClick={() => void move(1)} aria-label="Mục tiếp theo" disabled={busy || (!next && (!query.hasNextPage || index < 0))}>
        <span>{busy ? "Đang tải" : "Tiếp"}</span><ChevronRight size={21} aria-hidden="true" />
      </button>
      {index < 0 && query.hasNextPage && <button type="button" className="knowledge-slide-locate" disabled={busy}
        onClick={() => void locateCurrent()}>{busy ? "Đang tìm…" : "Tìm vị trí trong danh sách"}</button>}
      {jumpOpen && index >= 0 && (ids.length > 1 || query.hasNextPage) && <div className="knowledge-slide-jump-panel" id={jumpId}>
        <label>Tìm mục đã tải
          <input type="search" value={jumpSearch} onChange={event => setJumpSearch(event.target.value)}
            placeholder="Từ, nghĩa hoặc cách đọc" autoComplete="off" autoCapitalize="none" />
        </label>
        {searchTerm && <small role="status">{jumpOptions.length} mục khớp trong danh sách đã tải</small>}
        <label>Đi đến mục
          <select aria-label="Đi đến mục" value={jumpValue} disabled={busy || jumpOptions.length === 0} onChange={event => jumpTo(event.target.value)}>
            {!jumpValue && <option value="" disabled>{jumpOptions.length ? "Chọn mục phù hợp" : "Không có mục khớp"}</option>}
            {jumpOptions.map(({id, position, title}) => <option key={id} value={id}>{position + 1} · {title}</option>)}
          </select>
        </label>
        <div className="knowledge-slide-jump-more">
          <small aria-live="polite">{query.hasNextPage ? "Đã tải " + ids.length + " mục" : "Đã tải hết " + ids.length + " mục"}</small>
          {query.hasNextPage && <button type="button" disabled={busy} onClick={() => void loadJumpMore()}>
            {busy ? "Đang tải…" : "Tải thêm mục"}
          </button>}
        </div>
        {jumpNotice && <small role="status">{jumpNotice}</small>}
      </div>}
    </nav>
    {notice && <p className="knowledge-slide-notice" role="status">{notice}</p>}
    <div className={"knowledge-swipe-area" + (direction ? " slide-enter-" + direction : "")}
      onTouchStart={touchStart} onTouchMove={touchMove} onTouchEnd={touchEnd}
      onTouchCancel={() => {gesture.current = null;}}>
      {children}
    </div>
  </div>;
}
