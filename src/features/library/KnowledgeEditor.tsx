import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Link,
  useNavigate,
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
    cache = useQueryClient();
  const [draft, setDraft] = useState(initial),
    [issues, setIssues] = useState<EditorIssue[]>([]),
    [error, setError] = useState<unknown>(null),
    [duplicateId, setDuplicateId] = useState<string>();
  const mounted = useRef(true),
    errorRef = useRef<HTMLDivElement>(null),
    nextExample = useRef(0);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (issues.length || error) errorRef.current?.focus();
  }, [issues, error]);
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty]);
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
        setDuplicateId(duplicates[0].id);
        throw new KnowledgeDuplicateError();
      }
      return item
        ? knowledgeService.update(workspaceId, item.id, input)
        : knowledgeService.create(workspaceId, input);
    },
    onSuccess: (saved) => {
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
      if (mounted.current)
        navigate(`/library/items/${saved.id}`, { replace: true });
    },
    onError: (failure) => {
      if (mounted.current) setError(failure);
    },
  });
  function change<K extends keyof EditorDraft>(key: K, value: EditorDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setIssues([]);
    setError(null);
    setDuplicateId(undefined);
  }
  function cancel() {
    if (
      !dirty ||
      window.confirm("Bạn có thay đổi chưa lưu. Hủy những thay đổi này?")
    )
      navigate(cancelTo);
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
            Hãy lưu trước khi chuyển không gian; biểu mẫu sẽ được làm mới khi
            đổi workspace.
          </p>
        </div>
      </header>
      <form
        className="knowledge-editor card"
        noValidate
        aria-busy={save.isPending}
        onSubmit={(event) => {
          event.preventDefault();
          if (save.isPending) return;
          setError(null);
          setDuplicateId(undefined);
          const parsed = validateEditor(draft);
          if (!parsed.success) {
            setIssues(parsed.issues);
            return;
          }
          setIssues([]);
          save.mutate(parsed.data);
        }}
      >
        <fieldset disabled={save.isPending} className="editor-fields">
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
                      id: `new-${nextExample.current++}`,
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
            {!!error && <p>{knowledgeWriteError(error)}</p>}
            {duplicateId && (
              <Link to={`/library/items/${duplicateId}`}>
                Xem kiến thức đã có
              </Link>
            )}
          </div>
        )}
        <div className="editor-actions">
          <button type="button" disabled={save.isPending} onClick={cancel}>
            Hủy
          </button>
          <button className="primary" type="submit" disabled={save.isPending}>
            <Save size={17} aria-hidden="true" />
            {save.isPending ? "Đang lưu…" : "Lưu kiến thức"}
          </button>
        </div>
      </form>
    </>
  );
}
