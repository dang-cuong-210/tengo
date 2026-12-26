import { knowledgeInputSchema, libraryIdSchema, type ValidKnowledgeInput } from "../lib/validation/knowledge";
import { knowledgeService } from "./knowledge";

export const contentBatchLimit = 50;
export type ContentWrite = {
  id: string;
  updatedAt: string;
  input: ValidKnowledgeInput;
};
export type ContentOutcome = { id: string; status: "saved" | "failed" | "skipped"; message?: string };
function failureMessage(error: unknown) {
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  if (code === "PGRST116") return "Mục đã thay đổi, bị xóa hoặc không còn truy cập được. Hãy tải lại và kiểm tra.";
  if (code === "23505" || code === "knowledge_duplicate") return "Tiêu đề trùng với mục đã có.";
  if (code === "42501" || code === "23514" || code === "23503") return "Dữ liệu hoặc quyền truy cập không hợp lệ.";
  return "Chưa xác nhận được kết quả lưu. Kiểm tra lại dữ liệu trước khi thử tiếp.";
}

export async function saveContentBatch(
  workspaceId: string,
  entries: ContentWrite[],
  shouldContinue: () => boolean = () => true,
): Promise<ContentOutcome[]> {
  libraryIdSchema.parse(workspaceId);
  if (!entries.length || entries.length > contentBatchLimit || new Set(entries.map(row => row.id)).size !== entries.length)
    throw new Error("Lựa chọn chỉnh sửa không hợp lệ.");
  // Validate the entire batch before any writes and require a server revision on every row.
  const valid = entries.map((row) => {
    if (!row.updatedAt || !Number.isFinite(Date.parse(row.updatedAt))) throw new Error("Thiếu phiên bản dữ liệu.");
    return { id: libraryIdSchema.parse(row.id), updatedAt: row.updatedAt, input: knowledgeInputSchema.parse(row.input) };
  });
  const outcomes: ContentOutcome[] = [];
  // Independent conditional writes; deliberately don't retry ambiguous responses.
  for (const row of valid) {
    if (!shouldContinue()) {
      outcomes.push({ id: row.id, status: "skipped", message: "Đã dừng trước khi gửi." });
      continue;
    }
    try {
      await knowledgeService.update(workspaceId, row.id, row.input, row.updatedAt);
      outcomes.push({ id: row.id, status: "saved" });
    } catch (error) {
      outcomes.push({ id: row.id, status: "failed", message: failureMessage(error) });
    }
  }
  return outcomes;
}
