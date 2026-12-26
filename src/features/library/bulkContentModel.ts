import { knowledgeInputSchema, type ValidKnowledgeInput } from "../../lib/validation/knowledge";
import type { KnowledgeItem, KnowledgeKind } from "../../types/knowledge";
import { newEditorDraft, editorPayload, fieldLabels, type EditorDraft } from "./editorModel";

export type ContentField = Exclude<keyof EditorDraft, "kind" | "format" | "examples">;
const common: ContentField[] = ["title", "meaning", "notes"];
const extra: Record<KnowledgeKind, ContentField[]> = {
  vocabulary: ["reading", "part_of_speech"],
  grammar: ["pattern", "explanation"],
  kanji: ["onyomi", "kunyomi", "stroke_count", "radicals"],
  hanzi: ["pinyin", "simplified", "traditional", "stroke_count"],
  phrase: ["reading", "context"],
  note: ["body"],
};
export const contentFields = [...new Set([...common, ...Object.values(extra).flat()])];
export function applicableField(kind: KnowledgeKind, field: ContentField) {
  return common.includes(field) || extra[kind].includes(field);
}
export type ContentDraft = Partial<Record<ContentField, string>>;
export type ContentDrafts = Record<string, ContentDraft>;
export type PreparedEdit = {
  id: string;
  title: string;
  updatedAt: string;
  input: ValidKnowledgeInput;
};
export type Change = { field: ContentField; before: string; after: string };
export type PreviewRow = {
  id: string;
  title: string;
  changes: Change[];
  edit?: PreparedEdit;
  issue?: string;
};
export function valueOf(item: KnowledgeItem, field: ContentField) {
  return newEditorDraft(item.kind, item)[field];
}
export function draftValue(item: KnowledgeItem, field: ContentField, drafts: ContentDrafts) {
  return drafts[item.id]?.[field] ?? valueOf(item, field);
}
export function changeDraft(drafts: ContentDrafts, item: KnowledgeItem, field: ContentField, value: string): ContentDrafts {
  if (!applicableField(item.kind, field)) return drafts;
  return { ...drafts, [item.id]: { ...drafts[item.id], [field]: value } };
}
export function replaceDraftValues(items: KnowledgeItem[], drafts: ContentDrafts, field: ContentField, find: string, replacement: string) {
  if (!find) return drafts;
  let next = drafts;
  for (const item of items) {
    if (!applicableField(item.kind, field)) continue;
    const value = draftValue(item, field, drafts);
    if (value.includes(find)) {
      const parts = value.split(find);
      if (value.length + (parts.length - 1) * (replacement.length - find.length) > 50000)
        throw new Error("Nội dung sau thay thế quá dài. Hãy thu hẹp thao tác.");
      next = changeDraft(next, item, field, parts.join(replacement));
    }
  }
  return next;
}

export function prepareContentEdits(items: KnowledgeItem[], drafts: ContentDrafts): PreviewRow[] {
  return items.flatMap<PreviewRow>((item) => {
    const original = newEditorDraft(item.kind, item);
    const changes: Change[] = [];
    const next = { ...original };
    for (const field of contentFields) {
      const value = drafts[item.id]?.[field];
      if (value === undefined || !applicableField(item.kind, field) || value === original[field]) continue;
      next[field] = value;
      changes.push({ field, before: original[field], after: value });
    }
    if (!changes.length) return [];
    const row = { id: item.id, title: item.title, changes };
    // Only replace explicitly edited fields; otherwise preserve original arrays,
    // example translations, note format, and other attributes exactly.
    const transformed = editorPayload(next) as {
      title: string; meaning: string; notes: string; attributes: Record<string, unknown>;
    };
    const payload = {
      kind: item.kind, title: item.title, meaning: item.meaning, notes: item.notes,
      attributes: { ...item.attributes } as Record<string, unknown>,
    };
    for (const { field } of changes) {
      if (field === "title" || field === "meaning" || field === "notes")
        payload[field] = transformed[field];
      else {
        const value = transformed.attributes[field];
        if (value === undefined) delete payload.attributes[field];
        else payload.attributes[field] = value;
      }
    }
    const parsed = knowledgeInputSchema.safeParse(payload);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const field = issue.path.filter((part) => part !== "attributes")[0];
      return [{ ...row, issue: (fieldLabels[String(field)] ?? "Dữ liệu") + ": không hợp lệ. Hãy kiểm tra độ dài và trường bắt buộc." }];
    }
    return [{ ...row, edit: { id: item.id, title: item.title, updatedAt: item.updated_at, input: parsed.data } }];
  });
}
