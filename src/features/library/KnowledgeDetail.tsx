import { SpeakButton } from "../speech/SpeakButton";
import { ItemRelationships } from "./ItemRelationships";
import { useQuery } from "@tanstack/react-query";
import { levelLabel } from "./levels";
import { Link, useParams, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import type { KnowledgeItem } from "../../types/knowledge";
import { libraryIdSchema } from "../../lib/validation/knowledge";
import { libraryService } from "../../services/library";
import { useLibraryContext } from "./LibraryLayout";
import { categories, formatDate, reading } from "./catalog";
import { KnowledgeActions } from "./KnowledgeActions";
import { KnowledgeSlides } from "./KnowledgeSlides";
import {
  LibraryBack,
  LibraryEmpty,
  LibraryError,
  LibraryLoading,
} from "./LibraryUI";
export default function KnowledgeDetail() {
  const location = useLocation();
  const returnTo =
    typeof location.state?.libraryReturn === "string" &&
    /^\/library(?:[/?]|$)/.test(location.state.libraryReturn)
      ? location.state.libraryReturn
      : undefined;
  const { id } = useParams(),
    { userId, workspaceId, language, timezone } = useLibraryContext();
  const valid = libraryIdSchema.safeParse(id).success;
  const query = useQuery({
    queryKey: ["library", userId, workspaceId, "detail", id],
    queryFn: () => libraryService.detail(workspaceId, id!),
    enabled: valid,
    staleTime: 15000,
  });
  if (!valid)
    return (
      <>
        <LibraryBack />
        <LibraryEmpty
          title="Không tìm thấy kiến thức"
          text="Liên kết không hợp lệ hoặc kiến thức không thuộc không gian hiện tại."
        />
      </>
    );
  if (query.isPending) return <LibraryLoading />;
  if (query.isError) {
    const missing =
      typeof query.error === "object" &&
      query.error !== null &&
      "code" in query.error &&
      query.error.code === "PGRST116";
    return (
      <>
        <LibraryBack />
        {missing ? (
          <LibraryEmpty
            title="Không tìm thấy kiến thức"
            text="Kiến thức đã được xóa hoặc không thuộc không gian hiện tại."
          />
        ) : (
          <LibraryError
            error={query.error}
            retry={() => void query.refetch()}
          />
        )}
      </>
    );
  }
  const { item, tags, collections } = query.data,
    meta = categories[item.kind],
    pronunciation = reading(item);
  return (
    <>
      <LibraryBack to={returnTo ?? `/library/category/${item.kind}`}>
        {returnTo ? "Quay lại kết quả" : meta.label}
      </LibraryBack>
      <KnowledgeActions key={`actions:${item.id}`} item={item} />
      <KnowledgeSlides itemId={item.id}>
      <article className="knowledge-detail">
        <header className="knowledge-detail-header">
          <span
            className={`knowledge-type tone-${meta.tone}`}
            aria-hidden="true"
          >
            {meta.glyph}
          </span>
          <p className="library-eyebrow">
            {meta.label} · {language.name}
          </p>
          <div className="speech-line">
            <h1 lang={language.language_code}>{item.title}</h1>
            <SpeakButton
              text={item.title}
              languageCode={language.language_code}
              compact
            />
          </div>
          {pronunciation && (
            <p className="detail-reading" lang={language.language_code}>
              {pronunciation}
            </p>
          )}
          <p className="library-sort">
            Đã thêm{" "}
            <time dateTime={item.created_at}>
              {formatDate(item.created_at, timezone)}
            </time>
          </p>
        </header>
        <div className="detail-sections">
          <DetailSection title="Ý nghĩa">{item.meaning}</DetailSection>
          <Attributes item={item} languageCode={language.language_code} />
          <DetailSection title="Ghi chú">{item.notes}</DetailSection>
          <section className="detail-section">
            <h2>Tags & cấp độ</h2>
            {tags.length ? (
              <ul className="library-tags">
                {tags.map((tag) => (
                  <li key={tag.id}>
                    <span
                      className="tag-dot"
                      style={{ backgroundColor: tag.color ?? "var(--primary)" }}
                    />
                    {levelLabel(tag.name) ? (
                      <Link to={`/library?tag=${tag.id}`}>
                        {levelLabel(tag.name)}
                      </Link>
                    ) : (
                      tag.name
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="detail-muted">Chưa có tag.</p>
            )}
          </section>
          <section className="detail-section">
            <h2>Chủ đề · Bộ sưu tập liên quan</h2>
            {collections.length ? (
              <ul className="detail-collections">
                {collections.map((collection) => (
                  <li key={collection.id}>
                    <Link to={`/library/collections/${collection.id}`}>
                      {collection.name}
                      <span aria-hidden="true"> ↗</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="detail-muted">Chưa thuộc bộ sưu tập nào.</p>
            )}
          </section>
        </div>
      </article>
      </KnowledgeSlides>
      <ItemRelationships
        key={`relationships:${item.id}`}
        itemId={item.id}
        tags={tags}
        collections={collections}
      />
    </>
  );
}
function DetailSection({
  title,
  children,
  lang,
}: {
  title: string;
  children: ReactNode;
  lang?: string;
}) {
  if (children === undefined || children === null || children === "")
    return null;
  return (
    <section className="detail-section">
      <h2>{title}</h2>
      <div className="detail-text" lang={lang}>
        {children}
      </div>
    </section>
  );
}
function Attributes({
  item,
  languageCode,
}: {
  item: KnowledgeItem;
  languageCode: string;
}) {
  const a = item.attributes;
  const examples = "examples" in a ? a.examples : undefined;
  return (
    <>
      {item.kind === "vocabulary" && (
        <DetailSection title="Từ loại">
          {item.attributes.part_of_speech?.join(" · ")}
        </DetailSection>
      )}
      {item.kind === "grammar" && (
        <>
          <DetailSection title="Cấu trúc" lang={languageCode}>
            {item.attributes.pattern}
          </DetailSection>
          <DetailSection title="Giải thích">
            {item.attributes.explanation}
          </DetailSection>
        </>
      )}
      {item.kind === "kanji" && (
        <>
          <DetailSection title="Âm On" lang="ja">
            {item.attributes.onyomi?.join(" · ")}
          </DetailSection>
          <DetailSection title="Âm Kun" lang="ja">
            {item.attributes.kunyomi?.join(" · ")}
          </DetailSection>
          <DetailSection title="Bộ thủ">
            {item.attributes.radicals?.join(" · ")}
          </DetailSection>
        </>
      )}
      {(item.kind === "kanji" || item.kind === "hanzi") && (
        <DetailSection title="Số nét">
          {item.attributes.stroke_count}
        </DetailSection>
      )}
      {item.kind === "hanzi" && (
        <>
          <DetailSection title="Giản thể" lang="zh-Hans">
            {item.attributes.simplified}
          </DetailSection>
          <DetailSection title="Phồn thể" lang="zh-Hant">
            {item.attributes.traditional}
          </DetailSection>
        </>
      )}
      {item.kind === "phrase" && (
        <DetailSection title="Ngữ cảnh">
          {item.attributes.context}
        </DetailSection>
      )}
      {item.kind === "note" && (
        <>
          <DetailSection title="Nội dung" lang={languageCode}>
            {item.attributes.body}
          </DetailSection>
          {item.attributes.format === "markdown" && (
            <p className="detail-muted">
              Ghi chú Markdown được hiển thị dưới dạng văn bản.
            </p>
          )}
        </>
      )}
      {examples?.length ? (
        <section className="detail-section">
          <h2>Ví dụ</h2>
          <ol className="detail-examples">
            {examples.map((example, index) => (
              <li key={index}>
                <div className="speech-line">
                  <p lang={languageCode}>{example.text}</p>
                  <SpeakButton
                    text={example.text}
                    languageCode={languageCode}
                    label={`Nghe ví dụ ${index + 1}`}
                    compact
                  />
                </div>
                {example.translation && (
                  <p className="speech-translation">{example.translation}</p>
                )}
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </>
  );
}
