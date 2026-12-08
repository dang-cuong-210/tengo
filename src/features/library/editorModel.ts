import { knowledgeInputSchema } from "../../lib/validation/knowledge";
import type { KnowledgeItem, KnowledgeKind } from "../../types/knowledge";
import type { z } from "zod";
import { errorMessage } from "../../services/errors";
export interface ExampleDraft {
  id: string;
  text: string;
  translation: string;
}
export interface EditorDraft {
  kind: KnowledgeKind;
  title: string;
  meaning: string;
  notes: string;
  reading: string;
  part_of_speech: string;
  pattern: string;
  explanation: string;
  onyomi: string;
  kunyomi: string;
  radicals: string;
  stroke_count: string;
  pinyin: string;
  simplified: string;
  traditional: string;
  context: string;
  body: string;
  format: "plain" | "markdown";
  examples: ExampleDraft[];
}
export const fieldLabels: Record<string, string> = {
  title: "Tiêu đề",
  meaning: "Nghĩa",
  notes: "Ghi chú",
  reading: "Cách đọc",
  part_of_speech: "Từ loại",
  pattern: "Cấu trúc",
  explanation: "Giải thích",
  onyomi: "Âm On",
  kunyomi: "Âm Kun",
  radicals: "Bộ thủ",
  stroke_count: "Số nét",
  pinyin: "Pinyin",
  simplified: "Giản thể",
  traditional: "Phồn thể",
  context: "Ngữ cảnh",
  body: "Nội dung",
  format: "Định dạng",
  examples: "Ví dụ",
};
export function newEditorDraft(
  kind: KnowledgeKind = "vocabulary",
  item?: KnowledgeItem,
): EditorDraft {
  const draft: EditorDraft = {
    kind,
    title: "",
    meaning: "",
    notes: "",
    reading: "",
    part_of_speech: "",
    pattern: "",
    explanation: "",
    onyomi: "",
    kunyomi: "",
    radicals: "",
    stroke_count: "",
    pinyin: "",
    simplified: "",
    traditional: "",
    context: "",
    body: "",
    format: "plain",
    examples: [],
  };
  if (!item) return draft;
  Object.assign(draft, {
    kind: item.kind,
    title: item.title,
    meaning: item.meaning,
    notes: item.notes,
  });
  for (const [key, value] of Object.entries(item.attributes)) {
    if (key === "examples")
      draft.examples = (value as { text: string; translation?: string }[]).map(
        (example, index) => ({
          id: `existing-${index}`,
          text: example.text,
          translation: example.translation ?? "",
        }),
      );
    else if (Array.isArray(value))
      Object.assign(draft, { [key]: value.join("\n") });
    else if (value !== undefined)
      Object.assign(draft, { [key]: String(value) });
  }
  return draft;
}
const optional = (value: string) => value.trim() || undefined;
const lines = (value: string) =>
  value.trim()
    ? value
        .split(/\r?\n/)
        .map((part) => part.trim())
        .filter(Boolean)
    : undefined;
export function editorPayload(draft: EditorDraft): unknown {
  const examples = draft.examples.length
    ? draft.examples.map(({ text, translation }) => ({
        text,
        translation: translation || undefined,
      }))
    : undefined;
  const strokes =
    draft.stroke_count.trim() === "" ? undefined : Number(draft.stroke_count);
  let attributes: Record<string, unknown>;
  switch (draft.kind) {
    case "vocabulary":
      attributes = {
        reading: optional(draft.reading),
        part_of_speech: lines(draft.part_of_speech),
        examples,
      };
      break;
    case "grammar":
      attributes = {
        pattern: draft.pattern,
        explanation: draft.explanation,
        examples,
      };
      break;
    case "kanji":
      attributes = {
        onyomi: lines(draft.onyomi),
        kunyomi: lines(draft.kunyomi),
        radicals: lines(draft.radicals),
        stroke_count: strokes,
        examples,
      };
      break;
    case "hanzi":
      attributes = {
        pinyin: draft.pinyin,
        simplified: optional(draft.simplified),
        traditional: optional(draft.traditional),
        stroke_count: strokes,
        examples,
      };
      break;
    case "phrase":
      attributes = {
        reading: optional(draft.reading),
        context: optional(draft.context),
        examples,
      };
      break;
    case "note":
      attributes = { body: draft.body, format: draft.format };
      break;
  }
  return {
    kind: draft.kind,
    title: draft.title,
    meaning: draft.meaning,
    notes: draft.notes,
    attributes,
  };
}
export interface EditorIssue {
  field: string;
  message: string;
}
export function editorIssues(
  issues: z.core.$ZodIssue[],
  draft: EditorDraft,
): EditorIssue[] {
  return issues.map((issue) => {
    const path = issue.path.map(String).filter((key) => key !== "attributes"),
      field =
        path[0] === "examples"
          ? path.join(".")
          : (path[0] ?? (draft.kind === "note" ? "body" : "title"));
    const label =
      path[0] === "examples" && path.length > 1
        ? `Ví dụ ${Number(path[1]) + 1} — ${path[2] === "translation" ? "bản dịch" : "nội dung"}`
        : (fieldLabels[path[0]] ?? "Dữ liệu");
    let detail = "Giá trị không hợp lệ.";
    if (issue.code === "too_small")
      detail =
        issue.origin === "number"
          ? `Nhập số nguyên từ ${issue.minimum} đến 64.`
          : "Không được để trống.";
    else if (issue.code === "too_big")
      detail =
        issue.origin === "number"
          ? "Nhập số nguyên từ 1 đến 64."
          : `Tối đa ${issue.maximum} ${issue.origin === "array" ? "mục" : "ký tự"}.`;
    else if (issue.code === "invalid_type")
      detail =
        path[0] === "stroke_count"
          ? "Nhập số nguyên từ 1 đến 64."
          : "Kiểu dữ liệu không hợp lệ.";
    else if (
      issue.code === "invalid_format" ||
      (path[0] === "title" && ["kanji", "hanzi"].includes(draft.kind))
    )
      detail = "Vui lòng nhập đúng một chữ Hán.";
    else if (issue.code === "custom") detail = issue.message;
    return { field: field || "title", message: `${label}: ${detail}` };
  });
}
export function validateEditor(draft: EditorDraft) {
  const parsed = knowledgeInputSchema.safeParse(editorPayload(draft));
  return parsed.success
    ? { success: true as const, data: parsed.data }
    : {
        success: false as const,
        issues: editorIssues(parsed.error.issues, draft),
      };
}
export function knowledgeWriteError(error: unknown): string {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String(error.code)
      : "";
  if (code === "knowledge_duplicate" || code === "23505")
    return "Kiến thức cùng loại và tiêu đề đã tồn tại trong không gian này. Hãy đổi tiêu đề hoặc mở kiến thức đã có.";
  if (code === "PGRST116")
    return "Kiến thức không còn tồn tại hoặc không thuộc không gian hiện tại. Vui lòng quay lại Thư viện.";
  if (code === "23503" || code === "23514" || code === "42501")
    return "Không thể lưu trong không gian này. Dữ liệu không hợp lệ hoặc bạn không có quyền truy cập. Hãy kiểm tra workspace và thử lại.";
  if (code === "editor_scope_changed")
    return "Không gian hoặc tài khoản đã thay đổi. Vui lòng mở lại biểu mẫu trong không gian hiện tại.";
  return errorMessage(error);
}
