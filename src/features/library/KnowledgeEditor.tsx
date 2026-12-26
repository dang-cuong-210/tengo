import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Link,
  useNavigate,
  useLocation,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Plus, Save, Trash2 } from "lucide-react";
import {
  knowledgeKinds,
  knowledgeKindSchema,
  libraryIdSchema,
  type ValidKnowledgeInput,
} from "../../lib/validation/knowledge";
import { knowledgeService } from "../../services/knowledge";
import { duplicateService } from "../../services/duplicates";
import type { libraryService } from "../../services/library";
import { KnowledgeDuplicateError } from "../../services/libraryScope";
import type { KnowledgeItem } from "../../types/knowledge";
import { useLibraryContext } from "./LibraryLayout";
import { categories } from "./catalog";
import { slideIds, slideSource } from "./slideNavigation";
import { DuplicateNotice } from "./DuplicateNotice";
import { MissingEditorDraft } from "./MissingEditorDraft";
import {
  readKnowledgeDraft,
  writeKnowledgeDraft,
  removeKnowledgeDraft,
  draftFailureMessage,
  type DraftFailure,
  type StoredKnowledgeDraft,
} from "./draftStorage";
import {
  LibraryBack,
  LibraryEmpty,
  LibraryError,
  LibraryLoading,
} from "./LibraryUI";
import {
  newEditorDraft,
  validateEditor,
  knowledgeWriteError,
  fieldLabels,
  type EditorDraft,
  type EditorIssue,
} from "./editorModel";
export default function KnowledgeEditor() {
  const { id } = useParams(),
    [params] = useSearchParams(),
    { userId, workspaceId } = useLibraryContext();
  const kind = knowledgeKindSchema.safeParse(params.get("kind"));
  const valid = !id || libraryIdSchema.safeParse(id).success;
  const query = useQuery({
    queryKey: ["library", userId, workspaceId, "editor", id],
    queryFn: () => knowledgeService.get(workspaceId, id!),
    enabled: !!id && valid,
  });
  if (!valid)
    return (
      <>
        <LibraryBack />
        <LibraryEmpty
          title="Không tìm thấy kiến thức"
          text="Liên kết chỉnh sửa không hợp lệ."
        />
      </>
    );
  if (id && query.isPending) return <LibraryLoading />;
  if (id && query.isError)
    return (
      <>
        <LibraryBack />
        {"code" in query.error && query.error.code === "PGRST116" ? (
          <>
            <LibraryEmpty
              title="Không tìm thấy kiến thức"
              text="Kiến thức đã được xóa hoặc không thuộc không gian hiện tại."
            />
            <MissingEditorDraft key={id} id={id} />
          </>
        ) : (
          <LibraryError
            error={query.error}
            retry={() => void query.refetch()}
          />
        )}
      </>
    );
  return (
    <EditorForm
      key={id ?? "new"}
      initial={newEditorDraft(
        kind.success ? kind.data : "vocabulary",
        id ? query.data : undefined,
      )}
      item={id ? query.data : undefined}
      cancelTo={
        id
          ? `/library/items/${id}`
          : kind.success
            ? `/library/category/${kind.data}`
            : "/library"
      }
    />
  );
}
function EditorForm({
  initial,
  item,
  cancelTo,
}: {
  initial: EditorDraft;
  item?: KnowledgeItem;
  cancelTo: string;
}) {
  const { userId, workspaceId, language } = useLibraryContext(),
    navigate = useNavigate(),
    location = useLocation(),
    cache = useQueryClient();
  const source = item ? slideSource(location.state?.libraryReturn) : null;
  const returnState = source ? { libraryReturn: source.returnTo, librarySlideIds: slideIds(location.state?.librarySlideIds) } : undefined;
  const scope = { userId, workspaceId, itemId: item?.id };
  const [initialRead] = useState(() => {
    const entry = readKnowledgeDraft(scope);
    return entry.value && item && entry.value.draft.kind !== item.kind
      ? { exists: true, error: "invalid" as const, value: undefined }
      : entry;
  });
  const [candidate, setCandidate] = useState(initialRead.value);
  const [stored, setStored] = useState<StoredKnowledgeDraft>();
  const [hasStored, setHasStored] = useState(initialRead.exists);
  const [storageError, setStorageError] = useState<DraftFailure | undefined>(
    initialRead.error,
  );
  const [baseline, setBaseline] = useState(initial);
  const [baseVersion, setBaseVersion] = useState(item?.updated_at ?? null);
  const [revision, setRevision] = useState<string | null>(
    initialRead.value?.revision ?? null,
  );
  const [conflict, setConflict] = useState<KnowledgeItem>();
  const [deleted, setDeleted] = useState(false);
  const [serverSaved, setServerSaved] = useState<KnowledgeItem>();
  const [composing, setComposing] = useState(false);
  const composingNow = useRef(false),
    submitting = useRef(false);
  const compositionEndTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const [probe, setProbe] = useState({ title: "", kind: initial.kind });
  const [draft, setDraft] = useState(initial),
    [issues, setIssues] = useState<EditorIssue[]>([]),
    [error, setError] = useState<unknown>(null),
    [duplicates, setDuplicates] = useState<KnowledgeItem[]>([]);
  const mounted = useRef(true),
    errorRef = useRef<HTMLDivElement>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
  // Keep the freshly fetched conflict until the query cache catches up, then
  // follow later refetches instead of pinning an old server snapshot.
  if (conflict && item?.updated_at === conflict.updated_at)
    setConflict(undefined);
  const latest = conflict ?? item;
  const serverChanged = !!item && !!latest && latest.updated_at !== baseVersion;
  function showConflict(current: KnowledgeItem) {
    setConflict(current);
    cache.setQueryData(
      ["library", userId, workspaceId, "editor", current.id],
      current,
    );
  }
  function persist(next: EditorDraft, version = baseVersion) {
    const result = writeKnowledgeDraft(scope, next, version, revision);
    setStorageError(result.error);
    if (result.value) {
      setRevision(result.value.revision);
      setStored(result.value);
      setHasStored(true);
    }
  }
  function restoreDraft() {
    if (!candidate) return;
    setDraft(candidate.draft);
    setBaseVersion(candidate.baseUpdatedAt);
    setStored(candidate);
    setCandidate(undefined);
    setStorageError(undefined);
    setIssues([]);
    setError(null);
  }
  function discardDraft() {
    if (
      !window.confirm(
        "Xóa bản nháp trên thiết bị và bỏ thay đổi trong biểu mẫu này? Dữ liệu trên Supabase không bị xóa.",
      )
    )
      return;
    const result = removeKnowledgeDraft(scope);
    if (result.error) {
      setStorageError(result.error);
      return;
    }
    setRevision(null);
    setCandidate(undefined);
    setStored(undefined);
    setHasStored(false);
    setStorageError(undefined);
    if (serverSaved) {
      navigate(`/library/items/${serverSaved.id}`, { replace: true, state: returnState });
      return;
    }
    const next = newEditorDraft(initial.kind, latest);
    setDraft(next);
    setBaseline(next);
    setBaseVersion(latest?.updated_at ?? null);
    setConflict(undefined);
    setIssues([]);
    setError(null);
    setDuplicates([]);
  }
  function resolveConflict(keepDraft: boolean) {
    if (!latest) return;
    const serverDraft = newEditorDraft(latest.kind, latest);
    setBaseline(serverDraft);
    setBaseVersion(latest.updated_at);
    setConflict(latest);
    setError(null);
    setIssues([]);
    cache.setQueryData(
      ["library", userId, workspaceId, "editor", latest.id],
      latest,
    );
    if (keepDraft) persist(draft, latest.updated_at);
    else {
      setDraft(serverDraft);
      const result = removeKnowledgeDraft(scope, revision);
      setStorageError(result.error);
      if (!result.error) {
        setRevision(null);
        setStored(undefined);
        setHasStored(false);
      }
    }
  }
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(compositionEndTimer.current);
    };
  }, []);
  useEffect(() => {
    if (issues.length || error) errorRef.current?.focus();
  }, [issues, error]);
  useEffect(() => {
    if (!dirty || serverSaved) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty, serverSaved]);
  const save = useMutation({
    mutationFn: async (input: ValidKnowledgeInput) => {
      if (!mounted.current) throw { code: "editor_scope_changed" };
      const duplicates = await duplicateService.find(workspaceId, {
        kind: input.kind,
        title: input.title,
        excludeId: item?.id,
      });
      if (!mounted.current) throw { code: "editor_scope_changed" };
      if (duplicates.length) {
        setDuplicates(duplicates);
        throw new KnowledgeDuplicateError();
      }
      try {
        if (item) {
          const current = await knowledgeService.get(workspaceId, item.id);
          if (!mounted.current) throw { code: "editor_scope_changed" };
          if (current.updated_at !== baseVersion) {
            showConflict(current);
            throw { code: "editor_conflict" };
          }
          return await knowledgeService.update(
            workspaceId,
            item.id,
            input,
            baseVersion!,
          );
        }
        return await knowledgeService.create(workspaceId, input);
      } catch (failure) {
        const code =
          failure && typeof failure === "object" && "code" in failure
            ? failure.code
            : undefined;
        if (mounted.current && code === "knowledge_duplicate") {
          const found = await duplicateService.find(workspaceId, {
            kind: input.kind,
            title: input.title,
            excludeId: item?.id,
          });
          if (mounted.current) setDuplicates(found);
        }
        if (mounted.current && item && code === "PGRST116") {
          try {
            const current = await knowledgeService.get(workspaceId, item.id);
            if (mounted.current) showConflict(current);
          } catch (readError) {
            if (
              readError &&
              typeof readError === "object" &&
              "code" in readError &&
              readError.code === "PGRST116" &&
              mounted.current
            )
              setDeleted(true);
          }
          throw { code: "editor_conflict" };
        }
        throw failure;
      }
    },
    onSuccess: (saved) => {
      const removed = removeKnowledgeDraft(scope, revision);
      if (mounted.current) setServerSaved(saved);
      cache.setQueryData(
        ["library", userId, workspaceId, "editor", saved.id],
        saved,
      );
      cache.setQueryData<Awaited<ReturnType<typeof libraryService.detail>>>(
        ["library", userId, workspaceId, "detail", saved.id],
        (previous) => (previous ? { ...previous, item: saved } : undefined),
      );
      void cache.invalidateQueries({
        queryKey: ["library", userId, workspaceId],
      });
      if (mounted.current && removed.error) {
        setStorageError(removed.error);
        return;
      }
      if (mounted.current)
        navigate(`/library/items/${saved.id}`, { replace: true, state: returnState });
    },
    onError: (failure) => {
      if (mounted.current) setError(failure);
    },
    onSettled: () => {
      submitting.current = false;
    },
  });
  useEffect(() => {
    if (composing || candidate || save.isPending || serverSaved) return;
    const timer = setTimeout(
      () => setProbe({ title: draft.title.trim(), kind: draft.kind }),
      450,
    );
    return () => clearTimeout(timer);
  }, [
    draft.title,
    draft.kind,
    composing,
    candidate,
    save.isPending,
    serverSaved,
  ]);
  const advisory = useQuery({
    queryKey: [
      "library",
      userId,
      workspaceId,
      "editor-duplicates",
      item?.id,
      probe.kind,
      probe.title,
    ],
    queryFn: () =>
      duplicateService.find(workspaceId, {
        kind: probe.kind,
        title: probe.title,
        excludeId: item?.id,
      }),
    enabled:
      !!probe.title &&
      !composing &&
      !candidate &&
      !save.isPending &&
      !serverSaved,
    retry: false,
  });
  const matchesProbe =
    probe.title === draft.title.trim() &&
    probe.kind === draft.kind &&
    !composing &&
    !candidate;
  const found = duplicates.length
    ? duplicates
    : matchesProbe
      ? (advisory.data ?? [])
      : [];
  function change<K extends keyof EditorDraft>(key: K, value: EditorDraft[K]) {
    const next = { ...draft, [key]: value };
    setDraft(next);
    persist(next);
    setIssues([]);
    setError(null);
    setDuplicates([]);
  }
  function cancel() {
    if (
      !dirty ||
      window.confirm(
        "Bạn có thay đổi chưa đồng bộ lên Supabase. Rời biểu mẫu? Bản nháp đã lưu trên thiết bị vẫn được giữ.",
      )
    )
      navigate(cancelTo, { state: returnState });
  }
  const fieldError = (field: string) =>
    issues.filter(
      (issue) => issue.field === field || issue.field.startsWith(field + "."),
    );
  function field(
    name: Exclude<keyof EditorDraft, "kind" | "examples" | "format">,
    {
      area = false,
      required = false,
      maxLength = 10000,
      hint,
    }: {
      area?: boolean;
      required?: boolean;
      maxLength?: number;
      hint?: string;
    } = {},
  ) {
    const errors = fieldError(name),
      id = `editor-${name}`,
      errorId = `${id}-error`,
      hintId = `${id}-hint`;
    const props = {
      id,
      value: draft[name],
      maxLength,
      required,
      "aria-invalid": errors.length > 0,
      "aria-labelledby": `${id}-label`,
      "aria-describedby":
        [hint ? hintId : "", errors.length ? errorId : ""]
          .filter(Boolean)
          .join(" ") || undefined,
      onChange: (
        event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => change(name, event.target.value),
      autoComplete: "off",
      autoCapitalize: "off",
      spellCheck: false,
    };
    return (
      <label className="editor-field" key={name} htmlFor={id}>
        <span id={`${id}-label`}>
          {fieldLabels[name]}
          {required && (
            <span className="editor-required" aria-hidden="true">
              {" "}
              *
            </span>
          )}
        </span>
        {area ? (
          <textarea {...props} rows={name === "body" ? 10 : 3} />
        ) : (
          <input
            {...props}
            type="text"
            inputMode={name === "stroke_count" ? "numeric" : undefined}
            enterKeyHint="next"
          />
        )}
        {hint && <small id={hintId}>{hint}</small>}
        {errors.length > 0 && (
          <span className="editor-field-error" id={errorId}>
            {errors.map((issue) => issue.message).join(" ")}
          </span>
        )}
      </label>
    );
  }
  function group(title: string, children: ReactNode) {
    return (
      <section className="editor-section">
        <h2>{title}</h2>
        <div className="editor-field-grid">{children}</div>
      </section>
    );
  }
  return (
    <>
      <button
        className="library-back editor-back"
        type="button"
        onClick={cancel}
        disabled={save.isPending}
      >
        <ArrowLeft size={17} aria-hidden="true" />
        Hủy và quay lại
      </button>
      <header className="library-heading">
        <div>
          <p className="library-eyebrow">
            {language.native_name} / {item ? "CHỈNH SỬA" : "KIẾN THỨC MỚI"}
          </p>
          <h1>{item ? "Chỉnh sửa kiến thức" : "Thêm kiến thức"}</h1>
          <p>
            Lưu vào không gian {language.name}.{" "}
            <span>Các trường có * là bắt buộc.</span>
          </p>
          <p className="editor-workspace-note">
            Bản nháp chỉ lưu trên thiết bị này, tách theo tài khoản và không
            gian học; chưa được đồng bộ lên Supabase.
          </p>
        </div>
      </header>
      <section
        className="editor-draft-panel card"
        aria-label="Bản nháp trên thiết bị"
      >
        {candidate ? (
          <>
            <h2>Có bản nháp chưa đồng bộ</h2>
            <p>
              {candidate.draft.title || "Chưa có tiêu đề"} ·{" "}
              {new Date(candidate.savedAt).toLocaleString("vi-VN")}
            </p>
            <button type="button" onClick={restoreDraft}>
              Khôi phục bản nháp
            </button>
          </>
        ) : (
          <p role="status">
            {serverSaved
              ? "Đã lưu kiến thức lên Supabase."
              : storageError
                ? draftFailureMessage(storageError)
                : stored
                  ? "Đã lưu bản nháp trên thiết bị. Chưa đồng bộ lên Supabase."
                  : dirty
                    ? "Thay đổi chưa được đồng bộ lên Supabase."
                    : "Bản nháp sẽ tự lưu trên thiết bị khi bạn nhập."}
          </p>
        )}
        {stored && !storageError && (
          <small>
            Lưu lúc {new Date(stored.savedAt).toLocaleString("vi-VN")}
          </small>
        )}
        {serverSaved && (
          <>
            {storageError && (
              <p>
                {draftFailureMessage(storageError)} Chưa xóa được bản nháp;
                không cần lưu kiến thức lần nữa.
              </p>
            )}
            <Link to={`/library/items/${serverSaved.id}`}>
              Xem kiến thức đã lưu
            </Link>
          </>
        )}
        {(hasStored || candidate || dirty || storageError) && (
          <button
            type="button"
            disabled={save.isPending}
            onClick={discardDraft}
          >
            Xóa bản nháp
          </button>
        )}
      </section>
      {!candidate && !serverSaved && (serverChanged || deleted) && (
        <section className="editor-conflict card" aria-label="Xung đột dữ liệu">
          <h2>Dữ liệu trên server đã thay đổi</h2>
          {deleted ? (
            <p>
              Kiến thức đã bị xóa hoặc không còn truy cập được. Bản nháp vẫn
              được giữ trên thiết bị; không thể ghi đè bản server.
            </p>
          ) : (
            <>
              <p>
                Bản nháp dựa trên phiên bản cũ. Đối chiếu nội dung trước khi
                tiếp tục; chưa có thay đổi nào được ghi lên server.
              </p>
              <h3>{latest?.title}</h3>
              <p className="detail-text">{latest?.meaning}</p>
              <Link
                to={`/library/items/${item!.id}`}
                target="_blank"
                rel="noopener"
              >
                Mở toàn bộ bản server trong tab mới
              </Link>
              <div className="metadata-actions">
                <button type="button" onClick={() => resolveConflict(false)}>
                  Dùng bản server
                </button>
                <button type="button" onClick={() => resolveConflict(true)}>
                  Giữ bản nháp, đối chiếu phiên bản mới
                </button>
              </div>
            </>
          )}
        </section>
      )}
      <DuplicateNotice
        items={found}
        onEdit={() => {
          setError(null);
          setIssues([]);
          document.getElementById("editor-title")?.focus();
        }}
      />
      {matchesProbe && advisory.isError && (
        <p className="detail-muted">
          Chưa kiểm tra trùng được. Ứng dụng sẽ kiểm tra lại trước khi lưu.
        </p>
      )}
      <form
        className="knowledge-editor card"
        noValidate
        aria-busy={save.isPending}
        onCompositionStart={() => {
          clearTimeout(compositionEndTimer.current);
          composingNow.current = true;
          setComposing(true);
        }}
        onCompositionEnd={() => {
          // Let the native IME commit normally. Keep submit blocked through the
          // rest of this event turn instead of preventing Enter's IME default.
          clearTimeout(compositionEndTimer.current);
          compositionEndTimer.current = setTimeout(() => {
            composingNow.current = false;
          }, 0);
          setComposing(false);
        }}
        onSubmit={(event) => {
          event.preventDefault();
          if (
            save.isPending ||
            submitting.current ||
            composingNow.current ||
            candidate ||
            serverChanged ||
            deleted ||
            serverSaved
          )
            return;
          setError(null);
          setDuplicates([]);
          const parsed = validateEditor(draft);
          if (!parsed.success) {
            setIssues(parsed.issues);
            return;
          }
          setIssues([]);
          submitting.current = true;
          save.mutate(parsed.data);
        }}
      >
        <fieldset
          disabled={save.isPending || !!candidate || !!serverSaved}
          className="editor-fields"
        >
          <legend className="sr-only">Nội dung kiến thức</legend>
          {group(
            "Thông tin chung",
            <>
              <label className="editor-field" htmlFor="editor-kind">
                <span id="editor-kind-label">
                  Loại kiến thức<span aria-hidden="true"> *</span>
                </span>
                <select
                  id="editor-kind"
                  aria-labelledby="editor-kind-label"
                  aria-describedby={item ? "editor-kind-hint" : undefined}
                  required
                  value={draft.kind}
                  disabled={!!item}
                  onChange={(event) => {
                    const kind = knowledgeKindSchema.parse(event.target.value);
                    change("kind", kind);
                  }}
                >
                  {knowledgeKinds.map((kind) => (
                    <option key={kind} value={kind}>
                      {categories[kind].label}
                    </option>
                  ))}
                </select>
                {item && (
                  <small id="editor-kind-hint">
                    Loại kiến thức được giữ nguyên khi chỉnh sửa.
                  </small>
                )}
              </label>
              {field("title", {
                required: true,
                maxLength: 300,
                hint:
                  draft.kind === "hanzi" || draft.kind === "kanji"
                    ? "Nhập đúng một chữ Hán, không kèm cách đọc."
                    : undefined,
              })}
              {field("meaning", {
                area: true,
                required: !["grammar", "note"].includes(draft.kind),
                maxLength: 10000,
              })}
            </>,
          )}
          {draft.kind === "vocabulary" &&
            group(
              "Cách dùng",
              <>
                {field("reading", { maxLength: 200 })}
                {field("part_of_speech", {
                  area: true,
                  maxLength: 2000,
                  hint: "Mỗi dòng một từ loại; tối đa 20 dòng, mỗi dòng 80 ký tự.",
                })}
              </>,
            )}
          {draft.kind === "grammar" &&
            group(
              "Ngữ pháp",
              <>
                {field("pattern", { required: true, maxLength: 500 })}
                {field("explanation", { area: true, required: true })}
              </>,
            )}
          {draft.kind === "kanji" &&
            group(
              "Cách đọc & cấu tạo",
              <>
                {field("onyomi", {
                  area: true,
                  maxLength: 3100,
                  hint: "Mỗi dòng một âm On; tối đa 30 dòng, mỗi dòng 100 ký tự.",
                })}
                {field("kunyomi", {
                  area: true,
                  maxLength: 3100,
                  hint: "Mỗi dòng một âm Kun; tối đa 30 dòng, mỗi dòng 100 ký tự.",
                })}
                {field("radicals", {
                  area: true,
                  maxLength: 1700,
                  hint: "Mỗi dòng một bộ thủ; tối đa 20 dòng, mỗi dòng 80 ký tự.",
                })}
                {field("stroke_count", {
                  maxLength: 2,
                  hint: "Số nguyên từ 1 đến 64; có thể để trống.",
                })}
              </>,
            )}
          {draft.kind === "hanzi" &&
            group(
              "Phát âm & chữ viết",
              <>
                {field("pinyin", { required: true, maxLength: 200 })}
                {field("simplified", {
                  maxLength: 300,
                  hint: "Nhập đúng một chữ Hán hoặc để trống.",
                })}
                {field("traditional", {
                  maxLength: 300,
                  hint: "Nhập đúng một chữ Hán hoặc để trống.",
                })}
                {field("stroke_count", {
                  maxLength: 2,
                  hint: "Số nguyên từ 1 đến 64; có thể để trống.",
                })}
              </>,
            )}
          {draft.kind === "phrase" &&
            group(
              "Cách dùng",
              <>
                {field("reading", { maxLength: 200 })}
                {field("context", { area: true, maxLength: 2000 })}
              </>,
            )}
          {draft.kind === "note" &&
            group(
              "Nội dung ghi chú",
              <>
                <label className="editor-field" htmlFor="editor-format">
                  <span id="editor-format-label">Định dạng</span>
                  <select
                    id="editor-format"
                    aria-labelledby="editor-format-label"
                    aria-describedby="editor-format-hint"
                    value={draft.format}
                    onChange={(event) =>
                      change(
                        "format",
                        event.target.value as "plain" | "markdown",
                      )
                    }
                  >
                    <option value="plain">Văn bản thuần</option>
                    <option value="markdown">Markdown</option>
                  </select>
                  <small id="editor-format-hint">
                    Markdown hiện được hiển thị như văn bản, không thực thi
                    HTML.
                  </small>
                </label>
                {field("body", {
                  area: true,
                  required: true,
                  maxLength: 50000,
                })}
              </>,
            )}
          {draft.kind !== "note" && (
            <section className="editor-section">
              <div className="library-section-heading">
                <h2>Ví dụ</h2>
                <span>{draft.examples.length}/20</span>
              </div>
              <div className="editor-examples">
                {draft.examples.map((example, index) => (
                  <fieldset key={example.id} className="editor-example">
                    <legend>Ví dụ {index + 1}</legend>
                    {(["text", "translation"] as const).map((key) => {
                      const path = `examples.${index}.${key}`,
                        errors = fieldError(path),
                        id = `editor-${path}`;
                      return (
                        <label className="editor-field" htmlFor={id} key={key}>
                          <span id={`${id}-label`}>
                            {key === "text" ? "Nội dung ví dụ" : "Bản dịch"}{" "}
                            {index + 1}
                            {key === "text" && (
                              <span aria-hidden="true"> *</span>
                            )}
                          </span>
                          <textarea
                            id={id}
                            rows={2}
                            maxLength={2000}
                            value={example[key]}
                            required={key === "text"}
                            aria-invalid={errors.length > 0}
                            aria-labelledby={`${id}-label`}
                            aria-describedby={
                              errors.length ? `${id}-error` : undefined
                            }
                            onChange={(event) =>
                              change(
                                "examples",
                                draft.examples.map((row) =>
                                  row.id === example.id
                                    ? { ...row, [key]: event.target.value }
                                    : row,
                                ),
                              )
                            }
                          />
                          {errors.length > 0 && (
                            <span
                              className="editor-field-error"
                              id={`${id}-error`}
                            >
                              {errors.map((issue) => issue.message).join(" ")}
                            </span>
                          )}
                        </label>
                      );
                    })}
                    <button
                      type="button"
                      className="editor-remove"
                      aria-label={`Xóa ví dụ ${index + 1}`}
                      onClick={() =>
                        change(
                          "examples",
                          draft.examples.filter((row) => row.id !== example.id),
                        )
                      }
                    >
                      <Trash2 size={15} aria-hidden="true" />
                      Xóa ví dụ
                    </button>
                  </fieldset>
                ))}
              </div>
              <button
                type="button"
                disabled={draft.examples.length >= 20}
                onClick={() =>
                  change("examples", [
                    ...draft.examples,
                    {
                      id: `new-${crypto.randomUUID()}`,
                      text: "",
                      translation: "",
                    },
                  ])
                }
              >
                <Plus size={16} aria-hidden="true" />
                Thêm ví dụ
              </button>
            </section>
          )}
          {group(
            "Ghi chú thêm",
            field("notes", { area: true, maxLength: 20000 }),
          )}
        </fieldset>
        {(issues.length > 0 || !!error) && (
          <div
            className="editor-alert error"
            role="alert"
            tabIndex={-1}
            ref={errorRef}
          >
            <h2>
              {issues.length
                ? "Vui lòng kiểm tra nội dung"
                : "Chưa thể lưu kiến thức"}
            </h2>
            {issues.length > 0 && (
              <ul>
                {issues.map((issue, index) => (
                  <li key={index}>
                    <a href={`#editor-${issue.field}`}>{issue.message}</a>
                  </li>
                ))}
              </ul>
            )}
            {!!error && (
              <p>
                {typeof error === "object" &&
                "code" in error &&
                error.code === "editor_conflict"
                  ? "Không thể lưu vì bản server đã thay đổi. Hãy đối chiếu dữ liệu; bản nháp của bạn vẫn được giữ."
                  : knowledgeWriteError(error)}
              </p>
            )}
          </div>
        )}
        <div className="editor-actions">
          <button type="button" disabled={save.isPending} onClick={cancel}>
            Hủy
          </button>
          <button
            className="primary"
            type="submit"
            disabled={
              save.isPending ||
              !!candidate ||
              serverChanged ||
              deleted ||
              !!serverSaved
            }
          >
            <Save size={17} aria-hidden="true" />
            {save.isPending ? "Đang lưu…" : "Lưu kiến thức"}
          </button>
        </div>
      </form>
    </>
  );
}
