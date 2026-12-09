import { z } from "zod";
import {
  knowledgeKindSchema,
  libraryIdSchema,
} from "../../lib/validation/knowledge";
import type { EditorDraft } from "./editorModel";
const text = z.string().max(50000);
// Explicit allowlist: never serialize a session, user object, password or token.
const draftSchema = z
  .object({
    kind: knowledgeKindSchema,
    title: z.string().max(300),
    meaning: text,
    notes: text,
    reading: text,
    part_of_speech: text,
    pattern: text,
    explanation: text,
    onyomi: text,
    kunyomi: text,
    radicals: text,
    stroke_count: text,
    pinyin: text,
    simplified: text,
    traditional: text,
    context: text,
    body: text,
    format: z.enum(["plain", "markdown"]),
    examples: z
      .array(
        z
          .object({ id: z.string().min(1).max(100), text, translation: text })
          .strict(),
      )
      .max(20)
      .refine(
        (rows) => new Set(rows.map((row) => row.id)).size === rows.length,
      ),
  })
  .strict();
export interface DraftScope {
  userId: string;
  workspaceId: string;
  itemId?: string;
}
const envelopeSchema = z
  .object({
    version: z.literal(1),
    userId: libraryIdSchema,
    workspaceId: libraryIdSchema,
    itemId: libraryIdSchema.nullable(),
    revision: libraryIdSchema,
    savedAt: z.string().datetime(),
    baseUpdatedAt: z.string().datetime({ offset: true }).nullable(),
    draft: draftSchema,
  })
  .strict();
export type StoredKnowledgeDraft = z.infer<typeof envelopeSchema>;
export type DraftFailure = "unavailable" | "invalid" | "changed";
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const maxBytes = 256000;
export function knowledgeDraftKey(scope: DraftScope) {
  libraryIdSchema.parse(scope.userId);
  libraryIdSchema.parse(scope.workspaceId);
  if (scope.itemId) libraryIdSchema.parse(scope.itemId);
  return `tengo:knowledge-draft:v1:${scope.userId}:${scope.workspaceId}:${scope.itemId ?? "new"}`;
}
export function readKnowledgeDraft(
  scope: DraftScope,
  storage?: Store,
): { value?: StoredKnowledgeDraft; error?: DraftFailure; exists: boolean } {
  try {
    const raw = (storage ?? window.localStorage).getItem(
      knowledgeDraftKey(scope),
    );
    if (raw === null) return { exists: false };
    if (new TextEncoder().encode(raw).length > maxBytes)
      return { exists: true, error: "invalid" };
    let decoded: unknown;
    try {
      decoded = JSON.parse(raw);
    } catch {
      return { exists: true, error: "invalid" };
    }
    const parsed = envelopeSchema.safeParse(decoded);
    if (!parsed.success) return { exists: true, error: "invalid" };
    const value = parsed.data;
    if (
      value.userId !== scope.userId ||
      value.workspaceId !== scope.workspaceId ||
      value.itemId !== (scope.itemId ?? null)
    )
      return { exists: true, error: "invalid" };
    return { exists: true, value };
  } catch {
    return { exists: true, error: "unavailable" };
  }
}
export function writeKnowledgeDraft(
  scope: DraftScope,
  draft: EditorDraft,
  baseUpdatedAt: string | null,
  expectedRevision: string | null,
  storage?: Store,
): { value?: StoredKnowledgeDraft; error?: DraftFailure } {
  try {
    const store = storage ?? window.localStorage,
      current = readKnowledgeDraft(scope, store);
    if (current.error === "unavailable") return { error: "unavailable" };
    if (
      (current.value && current.value.revision !== expectedRevision) ||
      (!current.exists && expectedRevision !== null)
    )
      return { error: "changed" };
    const value = envelopeSchema.parse({
      version: 1,
      ...scope,
      itemId: scope.itemId ?? null,
      revision: crypto.randomUUID(),
      savedAt: new Date().toISOString(),
      baseUpdatedAt,
      draft,
    });
    const encoded = JSON.stringify(value);
    if (new TextEncoder().encode(encoded).length > maxBytes)
      return { error: "unavailable" };
    store.setItem(knowledgeDraftKey(scope), encoded);
    return { value };
  } catch {
    return { error: "unavailable" };
  }
}
export function removeKnowledgeDraft(
  scope: DraftScope,
  expectedRevision?: string | null,
  storage?: Store,
): { error?: DraftFailure } {
  try {
    const store = storage ?? window.localStorage;
    if (expectedRevision !== undefined) {
      const current = readKnowledgeDraft(scope, store);
      if (current.error === "unavailable") return { error: "unavailable" };
      if (current.value && current.value.revision !== expectedRevision)
        return { error: "changed" };
    }
    store.removeItem(knowledgeDraftKey(scope));
    return {};
  } catch {
    return { error: "unavailable" };
  }
}
export function draftFailureMessage(error: DraftFailure) {
  return error === "changed"
    ? "Bản nháp đã thay đổi ở tab khác. Thay đổi trong tab này chưa được lưu vào bản nháp. Mở lại biểu mẫu để đọc bản mới nhất; không tự ghi đè."
    : error === "invalid"
      ? "Bản nháp trên thiết bị không hợp lệ hoặc thuộc phiên bản khác nên không được khôi phục. Bạn có thể xóa bản nháp và nhập lại."
      : "Không thể lưu bản nháp trên thiết bị (bộ nhớ đầy hoặc localStorage bị chặn). Hãy giữ tab mở và lưu lên Supabase để tránh mất nội dung.";
}
