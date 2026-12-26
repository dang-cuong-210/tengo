import { FavoriteButton } from "./FavoriteButton";
import { MemorizeButton } from "./MemorizeButton";
import { SpeakButton } from "../speech/SpeakButton";
import { BookOpen, ArrowLeft, ChevronRight, LoaderCircle } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import type { KnowledgeItem } from "../../types/knowledge";
import { ErrorNotice } from "../../components/feedback/Feedback";
import { categories, reading, meaningPreview, formatDate } from "./catalog";
import { slideWindow } from "./slideNavigation";
export function LibraryBack({
  to = "/library",
  children = "Thư viện",
}: {
  to?: string;
  children?: ReactNode;
}) {
  return (
    <Link className="library-back" to={to}>
      <ArrowLeft size={17} aria-hidden="true" />
      {children}
    </Link>
  );
}
export function LibraryEmpty({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <div className="library-empty card">
      <span className="library-empty-icon">
        <BookOpen size={30} aria-hidden="true" />
      </span>
      <h2>{title}</h2>
      <p>{text}</p>
      {children}
    </div>
  );
}
export function LibraryLoading() {
  return (
    <div className="library-loading" role="status">
      <LoaderCircle size={22} aria-hidden="true" />
      Đang tải thư viện…
    </div>
  );
}
export function LibraryError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <div className="library-error">
      <p>Chưa thể tải dữ liệu thư viện.</p>
      <ErrorNotice error={error} retry={retry} />
    </div>
  );
}
export function LibraryMore({
  pending,
  onClick,
}: {
  pending: boolean;
  onClick: () => void;
}) {
  return (
    <div className="library-more">
      <button disabled={pending} onClick={onClick}>
        {pending ? "Đang tải…" : "Xem thêm"}
      </button>
    </div>
  );
}
export function KnowledgeList({
  items,
  languageCode,
  timezone,
  selection,
}: {
  selection?: {
    selected: string[];
    toggle: (id: string) => void;
    disabled: boolean;
  };
  items: KnowledgeItem[];
  languageCode: string;
  timezone: string;
}) {
  const location = useLocation();
  const ids = items.map(item => item.id);
  return (
    <ul className="knowledge-list">
      {items.map((item) => {
        const meta = categories[item.kind],
          secondary = reading(item);
        return (
          <li
            key={item.id}
            className={`knowledge-list-entry${selection?.selected.includes(item.id) ? " bulk-selected" : ""}`}
          >
            {selection && (
              <label className="bulk-check">
                <input
                  type="checkbox"
                  aria-label={`Chọn: ${item.title}`}
                  checked={selection.selected.includes(item.id)}
                  disabled={selection.disabled}
                  onChange={() => selection.toggle(item.id)}
                />
              </label>
            )}
            <Link
              onClick={
                selection
                  ? (event) => {
                      event.preventDefault();
                      if (!selection.disabled) selection.toggle(item.id);
                    }
                  : undefined
              }
              className="knowledge-row"
              to={`/library/items/${item.id}`}
              state={{ libraryReturn: location.pathname + location.search, librarySlideIds: slideWindow(ids, item.id) }}
            >
              <span
                className={`knowledge-type tone-${meta.tone}`}
                aria-hidden="true"
              >
                {meta.glyph}
              </span>
              <span className="knowledge-row-content">
                <span className="knowledge-row-title" lang={languageCode}>
                  {item.title}
                </span>
                {secondary && (
                  <span className="knowledge-reading" lang={languageCode}>
                    {secondary}
                  </span>
                )}
                <span className="knowledge-meaning">
                  {meaningPreview(item)}
                </span>
                <span className="knowledge-row-meta">
                  {meta.label}
                  <span aria-hidden="true"> · </span>
                  <time dateTime={item.created_at}>
                    {formatDate(item.created_at, timezone)}
                  </time>
                </span>
              </span>
              <ChevronRight
                className="knowledge-chevron"
                size={18}
                aria-hidden="true"
              />
            </Link>
            {!selection && (
              <>
                <SpeakButton
                  text={item.title}
                  languageCode={languageCode}
                  label={`Nghe phát âm: ${item.title}`}
                  compact
                />
                <FavoriteButton item={item} compact />
                <MemorizeButton item={item} compact />
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
